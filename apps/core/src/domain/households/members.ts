import { randomUUID } from 'node:crypto'
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { moveOrders } from '../firm/service'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { firmOfHousehold } from './file'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SIGNING = ['legal_representative', 'authorised_signatory'] as const

const id = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v.toLowerCase() : null)

async function currentMembers(tx: Pick<Database, 'select'>, householdId: string) {
  return (
    tx
      .select({ personId: t.householdMember.personId, id: t.householdMember.id })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)))
      // The first to join first: the next main contact, when one is chosen for the adviser.
      .orderBy(asc(t.householdMember.startedOn), asc(t.householdMember.createdAt))
  )
}

/**
 * The household's holders a person takes along when leaving it (D2 v150 states 8 and 9): their
 * own, and each company of which they are the only person signing among the household's members
 * (its validated legal representative or authorised signatory). A company someone else of the
 * household signs for stays.
 */
async function goingWith(
  tx: Tx,
  householdId: string,
  personId: string,
  members: string[],
  today: string,
): Promise<string[]> {
  const holders = await tx
    .select({
      id: t.holder.id,
      personId: t.holder.personId,
      organisationId: t.holder.organisationId,
    })
    .from(t.holder)
    .where(eq(t.holder.householdId, householdId))
  // The last member takes every holder: a household is never left with companies and nobody.
  if (members.length === 1 && members[0] === personId) return holders.map((h) => h.id)
  const companies = holders.flatMap((h) => (h.organisationId ? [h.organisationId] : []))
  const signing =
    companies.length === 0
      ? []
      : await tx
          .select({
            personId: t.relationship.fromPersonId,
            organisationId: t.relationship.toOrganisationId,
          })
          .from(t.relationship)
          .where(
            and(
              inArray(t.relationship.toOrganisationId, companies),
              eq(t.relationship.status, 'validated'),
              inArray(t.relationship.type, [...SIGNING]),
              // A relationship that ended no longer signs.
              or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
            ),
          )
  return holders.flatMap((h) => {
    if (h.personId) return h.personId === personId ? [h.id] : []
    const who = new Set(
      signing.flatMap((s) =>
        s.organisationId === h.organisationId && s.personId && members.includes(s.personId)
          ? [s.personId]
          : [],
      ),
    )
    return who.size === 1 && who.has(personId) ? [h.id] : []
  })
}

/**
 * A person leaves their household for another of the same firm: their membership ends today,
 * their holders and the companies that go with them move, their holders take the referent of the
 * household they join, and their review of the year moves with them (it stays theirs). The old
 * household gets a new main contact when they were it.
 */
async function move(
  tx: Tx,
  w: Writer,
  from: { id: string; firmId: string; main: string | null },
  to: { id: string; referentId: string | null },
  personId: string,
  members: string[],
  newMain: string | null,
  /** The line on the person's own file (PAR-21 « Activité », D2 v150 state 6), if any. */
  line: { action: 'holder.household_joined' | 'holder.household_left'; label: Label } | null,
) {
  const today = parisDay(w.now)
  const holders = await goingWith(tx, from.id, personId, members, today)
  const before = holders.length
    ? await tx
        .select({ id: t.holder.id, referent: t.holder.referentAdviserId })
        .from(t.holder)
        .where(inArray(t.holder.id, holders))
    : []
  await tx
    .update(t.householdMember)
    .set({ endedOn: today })
    .where(
      and(
        eq(t.householdMember.householdId, from.id),
        eq(t.householdMember.personId, personId),
        isNull(t.householdMember.endedOn),
      ),
    )
  const [again] = await tx
    .select({ id: t.householdMember.id })
    .from(t.householdMember)
    .where(and(eq(t.householdMember.householdId, to.id), eq(t.householdMember.personId, personId)))
  if (again)
    await tx
      .update(t.householdMember)
      .set({ endedOn: null, startedOn: today, tie: null })
      .where(eq(t.householdMember.id, again.id))
  else
    await tx.insert(t.householdMember).values({
      id: randomUUID(),
      householdId: to.id,
      adviserFirmId: from.firmId,
      personId,
      startedOn: today,
      createdAt: w.now,
    })
  if (holders.length > 0)
    await tx
      .update(t.holder)
      .set({
        householdId: to.id,
        ...(to.referentId ? { referentAdviserId: to.referentId } : {}),
        updatedAt: w.now,
      })
      .where(inArray(t.holder.id, holders))
  // A holder whose referent changes: its open orders follow, and the line says so, as when the
  // head of the firm reassigns (PAR-60).
  for (const h of before) {
    if (!to.referentId || h.referent === to.referentId) continue
    if (h.referent)
      await moveOrders(tx, w, eq(t.subscription.holderId, h.id), h.referent, () => to.referentId)
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: h.id,
      holderId: h.id,
      action: 'holder.referent_changed',
      before: { referentAdviserId: h.referent },
      after: { referentAdviserId: to.referentId },
      staffOnly: true,
    })
  }
  // Written in the lines below (`reviews`), as the table's rule asks.
  const reviews = await tx
    .update(t.clientReview)
    .set({ householdId: to.id, updatedAt: w.now })
    .where(
      and(
        eq(t.clientReview.householdId, from.id),
        eq(t.clientReview.personId, personId),
        eq(t.clientReview.year, Number(today.slice(0, 4))),
      ),
    )
    .returning({ id: t.clientReview.id })
  if (from.main === personId) {
    await tx
      .update(t.household)
      .set({ mainContactPersonId: newMain, updatedAt: w.now })
      .where(eq(t.household.id, from.id))
    await record(tx, w, {
      subjectType: 'household',
      subjectId: from.id,
      action: 'household.main_contact_changed',
      before: { personId },
      after: { personId: newMain },
    })
  }
  await record(tx, w, {
    subjectType: 'household',
    subjectId: from.id,
    action: 'household.member_left',
    after: { personId, to: to.id, holders, reviews: reviews.map((r) => r.id) },
  })
  await record(tx, w, {
    subjectType: 'household',
    subjectId: to.id,
    action: 'household.member_added',
    after: { personId, from: from.id, holders, reviews: reviews.map((r) => r.id) },
  })
  const [own] = await tx
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(eq(t.holder.personId, personId), eq(t.holder.adviserFirmId, from.firmId)))
  if (line && own)
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: own.id,
      holderId: own.id,
      action: line.action,
      after: {
        householdId: line.action === 'holder.household_joined' ? to.id : from.id,
        ...line.label,
      },
    })
}

/** How a line names a household: its name, or its main contact's. */
type Label = { name: string | null; contact: string | null }
async function labelOf(tx: Tx, householdId: string): Promise<Label> {
  const [h] = await tx
    .select({ name: t.household.name, first: t.person.firstNames, last: t.person.lastName })
    .from(t.household)
    .leftJoin(t.person, eq(t.person.id, t.household.mainContactPersonId))
    .where(eq(t.household.id, householdId))
  return {
    name: h?.name ?? null,
    contact: h?.first || h?.last ? [h.first, h.last].filter(Boolean).join(' ') : null,
  }
}

/**
 * `POST /v1/partner/households/{id}/main-contact` `{ personId }` (D2 v150 state 7, « Nommer
 * contact principal »): any adviser of the household's firm names one of its current members.
 */
export async function setMainContact(
  db: Database,
  w: Writer,
  householdId: string,
  input: { personId?: unknown },
): Promise<Outcome<{ personId: string }>> {
  const found = await firmOfHousehold(db, w.rights, householdId)
  if (!found.ok) return found
  const personId = id(input.personId)
  if (!personId) return invalid({ personId: 'required' })
  const hid = householdId.toLowerCase()
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, hid))
      .for('update')
    const members = (await currentMembers(tx, hid)).map((m) => m.personId)
    if (!members.includes(personId)) return invalid({ personId: 'not_a_member' })
    await tx
      .update(t.household)
      .set({ mainContactPersonId: personId, updatedAt: w.now })
      .where(eq(t.household.id, hid))
    await record(tx, w, {
      subjectType: 'household',
      subjectId: hid,
      action: 'household.main_contact_changed',
      before: { personId: locked?.main ?? null },
      after: { personId },
    })
    return ok({ personId })
  })
}

/**
 * `POST /v1/partner/households/{id}/departures` `{ personId, mainContactPersonId? }` (D2 v150
 * states 7 to 9, « Sortir du foyer »): a member of a household of several becomes a household of
 * one at the same firm, with the referent of the household they leave. Nothing goes to 1vest.
 * The main contact leaving names the new one first.
 */
export async function leaveHousehold(
  db: Database,
  w: Writer,
  householdId: string,
  input: { personId?: unknown; mainContactPersonId?: unknown },
): Promise<Outcome<{ householdId: string }>> {
  const found = await firmOfHousehold(db, w.rights, householdId)
  if (!found.ok) return found
  const personId = id(input.personId)
  if (!personId) return invalid({ personId: 'required' })
  const hid = householdId.toLowerCase()
  return atomically(db, async (tx) => {
    const [h] = await tx
      .select({ main: t.household.mainContactPersonId, referentId: t.household.referentAdviserId })
      .from(t.household)
      .where(eq(t.household.id, hid))
      .for('update')
    if (!h) return notFound()
    const members = (await currentMembers(tx, hid)).map((m) => m.personId)
    if (!members.includes(personId)) return invalid({ personId: 'not_a_member' })
    if (members.length < 2) return wrongStatus('household_of_one')
    let newMain: string | null = h.main
    if (h.main === personId) {
      newMain = id(input.mainContactPersonId)
      if (!newMain || newMain === personId || !members.includes(newMain))
        return invalid({ mainContactPersonId: 'required' })
    }
    const own = randomUUID()
    await tx.insert(t.household).values({
      id: own,
      adviserFirmId: found.value.firmId,
      referentAdviserId: h.referentId,
      mainContactPersonId: personId,
      createdBy: w.rights.userId,
      createdAt: w.now,
      updatedAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'household',
      subjectId: own,
      action: 'household.created',
      after: { personId, from: hid },
    })
    await move(
      tx,
      w,
      { id: hid, firmId: found.value.firmId, main: h.main },
      // Each holder keeps its own referent (« comme aujourd'hui », D2 v150 state 8): PAR-60 may
      // have given holders of one household different ones.
      { id: own, referentId: null },
      personId,
      members,
      newMain,
      { action: 'holder.household_left', label: await labelOf(tx, hid) },
    )
    return ok({ householdId: own })
  })
}

/**
 * `POST /v1/partner/households/{id}/members` `{ personId, name?, mainContactPersonId? }` (D2 v150
 * states 3 to 6, « Rattacher à un foyer »): a client of the firm joins this household from their
 * own, with what goes with them (as when leaving). Their holders take this household's referent.
 * A household of one joined gets its name, a household its main contact. A household left empty
 * is kept, with no member. Never across firms.
 */
export async function attachToHousehold(
  db: Database,
  w: Writer,
  householdId: string,
  input: { personId?: unknown; name?: unknown; mainContactPersonId?: unknown },
): Promise<Outcome<{ householdId: string }>> {
  const found = await firmOfHousehold(db, w.rights, householdId)
  if (!found.ok) return found
  const personId = id(input.personId)
  if (!personId) return invalid({ personId: 'required' })
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (name.length > 120) return invalid({ name: 'too_long' })
  const hid = householdId.toLowerCase()
  const firmId = found.value.firmId
  return atomically(db, async (tx) => {
    // Their current household at this firm: never another firm's.
    const [now] = await tx
      .select({ householdId: t.householdMember.householdId })
      .from(t.householdMember)
      .where(
        and(
          eq(t.householdMember.personId, personId),
          eq(t.householdMember.adviserFirmId, firmId),
          isNull(t.householdMember.endedOn),
        ),
      )
    if (!now) return invalid({ personId: 'not_a_client' })
    // Both households locked in the order of their ids: two crossed attaches wait, never deadlock.
    await tx
      .select({ id: t.household.id })
      .from(t.household)
      .where(inArray(t.household.id, [hid, now.householdId]))
      .orderBy(asc(t.household.id))
      .for('update')
    // Read again under the locks: a move under way in between is refused, never half-told.
    const [still] = await tx
      .select({ householdId: t.householdMember.householdId })
      .from(t.householdMember)
      .where(
        and(
          eq(t.householdMember.personId, personId),
          eq(t.householdMember.adviserFirmId, firmId),
          isNull(t.householdMember.endedOn),
        ),
      )
    if (still?.householdId !== now.householdId) return wrongStatus('moved')
    const [target] = await tx
      .select({
        main: t.household.mainContactPersonId,
        referentId: t.household.referentAdviserId,
        name: t.household.name,
      })
      .from(t.household)
      .where(eq(t.household.id, hid))
      .for('update')
    if (!target) return notFound()
    if (now.householdId === hid) return wrongStatus('already_a_member')
    const [from] = await tx
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, now.householdId))
      .for('update')
    const fromMembers = (await currentMembers(tx, now.householdId)).map((m) => m.personId)
    const targetMembers = (await currentMembers(tx, hid)).map((m) => m.personId)
    const main = input.mainContactPersonId === undefined ? null : id(input.mainContactPersonId)
    if (
      input.mainContactPersonId !== undefined &&
      (!main || ![...targetMembers, personId].includes(main))
    )
      return invalid({ mainContactPersonId: 'not_a_member' })
    // The household left keeps a main contact among those who stay.
    const staying = fromMembers.filter((p) => p !== personId)
    const fromMain = from?.main === personId ? (staying[0] ?? null) : (from?.main ?? null)
    const rename = targetMembers.length === 1 && name ? name : null
    if (rename)
      await tx
        .update(t.household)
        .set({ name: rename, updatedAt: w.now })
        .where(eq(t.household.id, hid))
    await move(
      tx,
      w,
      { id: now.householdId, firmId, main: from?.main ?? null },
      { id: hid, referentId: target.referentId },
      personId,
      fromMembers,
      fromMain,
      { action: 'holder.household_joined', label: await labelOf(tx, hid) },
    )
    // The line goes on the files of the household joined too (D2 v150 state 6, « sur les deux
    // fiches »), naming who joined.
    if (targetMembers.length > 0) {
      const [who] = await tx
        .select({
          first: t.person.firstNames,
          last: t.person.lastName,
          civility: t.person.civility,
        })
        .from(t.person)
        .where(eq(t.person.id, personId))
      const theirs = await tx
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(
          and(
            inArray(t.holder.personId, targetMembers),
            eq(t.holder.adviserFirmId, firmId),
            eq(t.holder.householdId, hid),
          ),
        )
      const label = await labelOf(tx, hid)
      for (const h of theirs)
        await record(tx, w, {
          subjectType: 'holder',
          subjectId: h.id,
          holderId: h.id,
          action: 'holder.household_joined',
          after: {
            householdId: hid,
            ...label,
            personId,
            personName: [who?.first, who?.last].filter(Boolean).join(' '),
            female: who?.civility === 'Mme',
          },
        })
    }
    const nextMain = main ?? target.main ?? personId
    if (nextMain !== target.main) {
      await tx
        .update(t.household)
        .set({ mainContactPersonId: nextMain, updatedAt: w.now })
        .where(eq(t.household.id, hid))
      await record(tx, w, {
        subjectType: 'household',
        subjectId: hid,
        action: 'household.main_contact_changed',
        before: { personId: target.main },
        after: { personId: nextMain },
      })
    }
    return ok({ householdId: hid })
  })
}

/**
 * `GET /v1/partner/households?q=` (D2 v150 state 4, « Foyer à rejoindre »): the firm's
 * households whose name or a client's matches, with their clients and referent; never another
 * firm's. At most 200.
 */
export async function searchHouseholds(
  db: Database,
  w: Pick<Writer, 'rights'>,
  input: { q?: string | null; firmId?: string | null },
): Promise<
  Outcome<
    {
      id: string
      name: string | null
      clients: { personId: string; firstNames: string; lastName: string; civility: string | null }[]
      referent: { id: string; name: string } | null
    }[]
  >
> {
  const rights = w.rights
  if (rights.audience !== 'partner') return notFound()
  const firms = rights.firms.map((f) => f.adviserFirmId)
  const firmId = input.firmId ?? (firms.length === 1 ? firms[0] : null)
  if (!firmId || !firms.includes(firmId)) return notFound()
  const q = (input.q ?? '').trim().toLocaleLowerCase('fr')
  const rows = await db
    .select({
      id: t.household.id,
      name: t.household.name,
      referentId: t.household.referentAdviserId,
      referentName: t.appUser.displayName,
      personId: t.householdMember.personId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
    })
    .from(t.household)
    .innerJoin(
      t.householdMember,
      and(eq(t.householdMember.householdId, t.household.id), isNull(t.householdMember.endedOn)),
    )
    .innerJoin(t.person, eq(t.person.id, t.householdMember.personId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.household.referentAdviserId))
    // The display filter of the guided journeys (PRD 50, 6.2).
    .where(and(eq(t.household.adviserFirmId, firmId), visible([t.household.visitorId])))
    .orderBy(asc(t.household.name), asc(t.person.lastName), asc(t.person.firstNames))
  const by = new Map<
    string,
    {
      id: string
      name: string | null
      clients: { personId: string; firstNames: string; lastName: string; civility: string | null }[]
      referent: { id: string; name: string } | null
    }
  >()
  for (const r of rows) {
    const h = by.get(r.id) ?? {
      id: r.id,
      name: r.name,
      clients: [],
      referent: r.referentId ? { id: r.referentId, name: r.referentName ?? '' } : null,
    }
    h.clients.push({
      personId: r.personId,
      firstNames: r.firstNames ?? '',
      lastName: r.lastName ?? '',
      civility: r.civility ?? null,
    })
    by.set(r.id, h)
  }
  const all = [...by.values()].filter(
    (h) =>
      !q ||
      (h.name ?? '').toLocaleLowerCase('fr').includes(q) ||
      h.clients.some((c) => `${c.firstNames} ${c.lastName}`.toLocaleLowerCase('fr').includes(q)),
  )
  return ok(all.slice(0, 200))
}

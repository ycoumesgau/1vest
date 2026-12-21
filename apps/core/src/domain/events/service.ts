import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { directUnits, firmUnits } from '../access/firm-units'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { READ } from '../demo/run-group'
import { parisDay } from '../documents/received'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { toMicro, unitsFor } from '../payments/centralisation'
import { dedicatedIbanOf } from '../payments/expected'
import { payStatement } from '../remuneration/backoffice'
import { adviserUsers } from '../subscriptions/people'
import { stateOf } from '../votes/consultations'
import { notify, record, type Tx, type Writer } from '../write'
import { NOTICE_CATEGORY } from './notice'

/**
 * Fund events (foundations 4.2, 6.5, 7.5; back-office PRD BO-82): a capital call, a distribution
 * or an assembly, entered by the middle office, never computed or estimated by the application.
 * `announced` (its day known, its amount possibly to confirm) → `confirmed` (an amount per unit
 * for a distribution, a share of each commitment for a call: one entitlement per holder, with its
 * payment) → `paid` (a call whose transfers are all matched; a distribution whose payments are all
 * sent, by « Payer la distribution » or one by one from BO-80); an assembly `announced` → `held`;
 * `cancelled` with a reason until a payment has moved. Each step tells the holders' users, and their
 * adviser for a stake its firm reads (N17, E10), never with an amount, a fund or a document name.
 */

export type EventKind = (typeof t.fundEventKind.enumValues)[number]
export type EventStatus = (typeof t.fundEventStatus.enumValues)[number]
type FundEvent = typeof t.fundEvent.$inferSelect

/** The amount of an event: euros per unit (a distribution), or basis points of a commitment (a call). */
export type EventAmount =
  | { basis: 'per_unit'; perUnit: string }
  | { basis: 'commitment_share'; commitmentShareBp: number }

export type AnnounceInput = {
  fundId: string
  shareClassId?: string | null
  kind: EventKind
  dueDate: string
  amount?: EventAmount | null
  noticeDocumentId?: string | null
}

const KINDS: readonly EventKind[] = ['capital_call', 'distribution', 'assembly']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** An id as the database holds one: anything else is unknown, never an error of the database. */
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value

/** Euros per unit as written: up to six decimals, above zero, below a million. */
const PER_UNIT = /^(0|[1-9]\d{0,5})(\.\d{1,6})?$/

/** Euros per unit in millionths of a euro, as an exact integer. */
export function perUnitMicro(perUnit: string): bigint {
  const [whole, fraction = ''] = perUnit.split('.')
  return BigInt(whole as string) * 1_000_000n + BigInt(fraction.padEnd(6, '0'))
}

/** Half up, on non-negative integers. */
const divRound = (n: bigint, d: bigint) => (n * 2n + d) / (2n * d)

/**
 * What a holder receives for its units: units × euros per unit, in cents, rounded to the
 * nearest cent (half up). Units are in the class's smallest fraction.
 */
export function perUnitCents(unitsScaled: number, unitDecimals: number, perUnit: string): number {
  const micro = perUnitMicro(perUnit)
  // cents = units / 10^d × micro / 10^6 × 100
  return Number(divRound(BigInt(unitsScaled) * micro, 10n ** BigInt(unitDecimals) * 10_000n))
}

/** A share of a commitment, in cents, to the nearest cent (half up). */
export const shareCents = (committed: number, bp: number) =>
  Number(divRound(BigInt(committed) * BigInt(bp), 10_000n))

/** The amount as given, checked against the kind; a refusal names the field. */
function checkedAmount(kind: EventKind, amount: unknown): Outcome<EventAmount | null> {
  if (amount == null) return ok(null)
  if (kind === 'assembly') return invalid({ amount: 'not_for_assembly' })
  const a = amount as Partial<{ basis: string; perUnit: unknown; commitmentShareBp: unknown }>
  if (kind === 'distribution') {
    if (a.basis !== 'per_unit') return invalid({ 'amount.basis': 'per_unit_expected' })
    if (
      typeof a.perUnit !== 'string' ||
      !PER_UNIT.test(a.perUnit) ||
      perUnitMicro(a.perUnit) === 0n
    )
      return invalid({ 'amount.perUnit': 'invalid' })
    return ok({ basis: 'per_unit', perUnit: a.perUnit })
  }
  if (a.basis !== 'commitment_share')
    return invalid({ 'amount.basis': 'commitment_share_expected' })
  const bp = a.commitmentShareBp
  if (typeof bp !== 'number' || !Number.isInteger(bp) || bp < 1 || bp > 10_000)
    return invalid({ 'amount.commitmentShareBp': 'invalid' })
  return ok({ basis: 'commitment_share', commitmentShareBp: bp })
}

const amountColumns = (amount: EventAmount | null) => ({
  amountBasis: amount?.basis ?? null,
  perUnit: amount?.basis === 'per_unit' ? amount.perUnit : null,
  commitmentShareBp: amount?.basis === 'commitment_share' ? amount.commitmentShareBp : null,
})

async function manager(db: Database | Tx, w: Writer): Promise<Refusal | null> {
  const decision = await authorize(db, w.rights, 'fund_event.manage', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/** The classes an event is on: its own, or every class of its fund. */
async function classesOf(tx: Tx | Database, e: Pick<FundEvent, 'fundId' | 'shareClassId'>) {
  return tx
    .select({ id: t.shareClass.id, unitDecimals: t.shareClass.unitDecimals })
    .from(t.shareClass)
    .where(e.shareClassId ? eq(t.shareClass.id, e.shareClassId) : eq(t.shareClass.fundId, e.fundId))
}

/**
 * The holders an event concerns: units held in its classes, or a commitment to its fund (a
 * call, or an event announced before its amount says which).
 */
export async function holdersOf(tx: Tx | Database, e: FundEvent): Promise<string[]> {
  const classes = (await classesOf(tx, e)).map((c) => c.id)
  const ids = new Set<string>()
  if (e.kind !== 'capital_call' && classes.length > 0) {
    for (const p of await tx
      .select({ holderId: t.position.holderId })
      .from(t.position)
      .where(and(inArray(t.position.shareClassId, classes), gt(t.position.unitsScaled, 0))))
      ids.add(p.holderId)
  }
  if (e.kind !== 'distribution') {
    for (const c of await tx
      .select({ holderId: t.commitment.holderId })
      .from(t.commitment)
      .where(eq(t.commitment.fundId, e.fundId)))
      ids.add(c.holderId)
  }
  return [...ids].sort()
}

/**
 * The investor-side users of the holders (grants on a holder or on its group, not on one
 * subscription: such a user sees neither the figures nor the calendar of the holder, foundations
 * 4.4).
 */
export async function investorUsersOf(tx: Tx, holderIds: readonly string[], now: Date) {
  if (holderIds.length === 0) return []
  const groups = (
    await tx
      .select({ clientGroupId: t.holder.clientGroupId })
      .from(t.holder)
      .where(inArray(t.holder.id, [...holderIds]))
  )
    .map((h) => h.clientGroupId)
    .filter((g): g is string => g !== null)
  const grants = await tx
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        or(
          inArray(t.accessGrant.holderId, [...holderIds]),
          groups.length > 0 ? inArray(t.accessGrant.clientGroupId, groups) : sql`false`,
        ),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
  return grants.map((g) => g.userId)
}

/** The referent adviser of each holder, or its firm's members when it has none. */
export async function adviserUsersOf(tx: Tx | Database, holderIds: readonly string[]) {
  if (holderIds.length === 0) return []
  const holders = await tx
    .select({
      id: t.holder.id,
      clientGroupId: t.holder.clientGroupId,
      adviserFirmId: t.holder.adviserFirmId,
      referentAdviserId: t.holder.referentAdviserId,
    })
    .from(t.holder)
    .where(inArray(t.holder.id, [...holderIds]))
  const users = new Set<string>()
  for (const h of holders) {
    for (const id of await adviserUsers(tx as Tx, {
      id: h.id,
      holderId: h.id,
      clientGroupId: h.clientGroupId,
      adviserFirmId: h.adviserFirmId,
      adviserUserId: h.referentAdviserId,
      initiatorUserId: null,
      ownerUserId: null,
    }))
      users.add(id)
  }
  return [...users]
}

/**
 * Of the holders an event concerns, those whose stake in it their firm reads (open point 24 a
 * and b): a commitment, or units in the event's classes once those her direct orders bought are
 * left out while she does not show them. Confirmed, the entitlements say it: an `advised` one, or
 * a `direct` one of a holder who shows her direct orders.
 */
export async function firmReadHolders(
  tx: Tx | Database,
  e: Pick<FundEvent, 'id' | 'kind' | 'fundId' | 'shareClassId'>,
  holderIds: readonly string[],
) {
  if (holderIds.length === 0) return new Set<string>()
  const entitled = await tx
    .select({
      holderId: t.eventEntitlement.holderId,
      origin: t.eventEntitlement.origin,
      shown: t.holder.directOrdersShown,
    })
    .from(t.eventEntitlement)
    .innerJoin(t.holder, eq(t.holder.id, t.eventEntitlement.holderId))
    .where(eq(t.eventEntitlement.fundEventId, e.id))
  if (entitled.length > 0)
    return new Set(entitled.filter((r) => r.origin !== 'direct' || r.shown).map((r) => r.holderId))
  const read = new Set<string>()
  if (e.kind !== 'distribution')
    for (const c of await tx
      .select({ holderId: t.commitment.holderId })
      .from(t.commitment)
      .where(
        and(eq(t.commitment.fundId, e.fundId), inArray(t.commitment.holderId, [...holderIds])),
      ))
      read.add(c.holderId)
  const classes = (await classesOf(tx, e)).map((c) => c.id)
  if (e.kind !== 'capital_call' && classes.length > 0)
    for (const p of await tx
      .select({ holderId: t.position.holderId })
      .from(t.position)
      .where(
        and(
          inArray(t.position.shareClassId, classes),
          inArray(t.position.holderId, [...holderIds]),
          sql`${firmUnits} > 0`,
        ),
      ))
      read.add(p.holderId)
  return read
}

/** Where N17 opens: the calendar of each side (INV-27, PAR-27). */
export const EVENT_TARGETS = { investor: '/portefeuille/calendrier', partner: '/agenda' } as const

/**
 * N17 (E10, push): the holders' users, and their advisers for the holders whose stake the firm
 * reads; each opens its own calendar.
 */
async function tell(tx: Tx, w: Writer, e: FundEvent, holderIds: readonly string[]) {
  const notice = { code: 'N17', subjectType: 'fund_event', subjectId: e.id } as const
  await notify(tx, w, await investorUsersOf(tx, holderIds, w.now), {
    ...notice,
    target: EVENT_TARGETS.investor,
  })
  const advised = [...(await firmReadHolders(tx, e, holderIds))]
  await notify(tx, w, await adviserUsersOf(tx, advised), {
    ...notice,
    target: EVENT_TARGETS.partner,
  })
}

/** BO-82 « Annoncer »: the event enters the calendars of the holders it concerns. */
export async function announceEvent(
  db: Database,
  w: Writer,
  input: AnnounceInput,
): Promise<Outcome<FundEvent>> {
  const refused = await manager(db, w)
  if (refused) return refused
  if (!isId(input.fundId)) return invalid({ fundId: 'unknown' })
  if (input.shareClassId != null && !isId(input.shareClassId))
    return invalid({ shareClassId: 'unknown' })
  if (input.noticeDocumentId != null && !isId(input.noticeDocumentId))
    return invalid({ noticeDocumentId: 'unknown' })
  if (!KINDS.includes(input.kind)) return invalid({ kind: 'unknown' })
  if (!isDay(input.dueDate)) return invalid({ dueDate: 'invalid' })
  // Announced ahead of its day, never after it: a past event is history, not a calendar entry.
  const today = parisDay(w.now)
  if (input.dueDate < today) return invalid({ dueDate: 'past' })
  const amount = checkedAmount(input.kind, input.amount)
  if (!amount.ok) return amount
  return atomically(db, async (tx) => {
    const [fund] = await tx.select().from(t.fund).where(eq(t.fund.id, input.fundId))
    if (!fund) return invalid({ fundId: 'unknown' })
    if (input.shareClassId) {
      const [cls] = await tx
        .select({ fundId: t.shareClass.fundId })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, input.shareClassId))
      if (cls?.fundId !== fund.id) return invalid({ shareClassId: 'unknown' })
    }
    // A call is made by tranches on a fund with commitments only (foundations 14): never on a
    // fund paid in full at subscription; it is a share of each commitment, so on every class.
    if (input.kind === 'capital_call') {
      if (input.shareClassId) return invalid({ shareClassId: 'not_for_call' })
      const [any] = await tx
        .select({ id: t.commitment.id })
        .from(t.commitment)
        .where(eq(t.commitment.fundId, fund.id))
        .limit(1)
      if (!any) return invalid({ kind: 'no_commitment' })
    }
    if (input.noticeDocumentId) {
      const refusal = await noticeRefusal(
        tx,
        input.noticeDocumentId,
        fund.id,
        input.shareClassId ?? null,
      )
      if (refusal) return refusal
      await publishNotice(tx, input.noticeDocumentId, w.now)
    }
    // Announced while J8 is played, its amount is one entered for the demo on a published fund: it is
    // marked « Exemple de démonstration » wherever it shows, as the seed's (the owner, 8 December
    // 2026; AGENTS rule 9).
    const [played] = await tx
      .select({ id: t.journeyRun.id })
      .from(t.journeyRun)
      .where(
        and(
          eq(t.journeyRun.journey, 'J8'),
          eq(t.journeyRun.state, 'started'),
          ne(t.journeyRun.entry, READ),
        ),
      )
      .limit(1)
    const [event] = await tx
      .insert(t.fundEvent)
      .values({
        fundId: fund.id,
        shareClassId: input.shareClassId ?? null,
        kind: input.kind,
        status: 'announced',
        example: Boolean(played),
        announcedOn: today,
        dueDate: input.dueDate,
        ...amountColumns(amount.value),
        noticeDocumentId: input.noticeDocumentId ?? null,
        createdBy: w.rights.userId,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning()
    const e = event as FundEvent
    await record(tx, w, {
      subjectType: 'fund_event',
      subjectId: e.id,
      action: 'fund_event.announced',
      after: { kind: e.kind, dueDate: e.dueDate, ...amountColumns(amount.value) },
    })
    await tell(tx, w, e, await holdersOf(tx, e))
    return ok(e)
  })
}

/**
 * A notice is one of the fund's own documents (generic), published and meant for the holders,
 * never a holder's nor one kept for the staff: each holder receives a copy of it. A notice the
 * middle office deposited for an event (`fileEventNotice`) waits unpublished until an event
 * names it; `publishNotice` then publishes it.
 */
async function noticeRefusal(
  tx: Tx,
  documentId: string,
  fundId: string,
  shareClassId: string | null,
) {
  const [doc] = await tx
    .select({
      class: t.document.class,
      fundId: t.document.fundId,
      shareClassId: t.document.shareClassId,
      visibility: t.document.visibility,
      publishedAt: t.document.publishedAt,
      category: t.document.category,
      deletedAt: t.document.deletedAt,
    })
    .from(t.document)
    .where(eq(t.document.id, documentId))
  // A document the holders already read, or a notice deposited for this event (still the
  // staff's, unpublished); of the event's class when it names one, never of another class.
  const readable = doc?.visibility !== 'staff_only' && doc?.publishedAt !== null
  const deposited =
    doc?.category === NOTICE_CATEGORY && doc.visibility === 'staff_only' && doc.publishedAt === null
  return doc &&
    doc.class === 'generic' &&
    doc.fundId === fundId &&
    (doc.shareClassId === null || doc.shareClassId === shareClassId) &&
    (readable || deposited) &&
    !doc.deletedAt
    ? null
    : invalid({ noticeDocumentId: 'unknown' })
}

/** A notice an event now names reaches the fund's holders: theirs, published, once. */
async function publishNotice(tx: Tx, documentId: string, now: Date) {
  await tx
    .update(t.document)
    .set({ visibility: 'fund_holders', publishedAt: now })
    .where(
      and(
        eq(t.document.id, documentId),
        eq(t.document.category, NOTICE_CATEGORY),
        isNull(t.document.publishedAt),
      ),
    )
}

export type EntitlementLine = {
  holderId: string
  holderName: string
  shareClassId: string | null
  /** Per unit: where the units came from (open point 24 b). Null on a commitment. */
  origin: 'direct' | 'advised' | null
  unitsScaled: number | null
  unitDecimals: number | null
  commitmentId: string | null
  commitmentAmount: number | null
  /**
   * What the fund's calls asked of the commitment before this one: called (its transfer matched)
   * and asked by a confirmed call still awaited (D3 v153 « Déjà appelé »). Null per unit.
   */
  calledBefore: number | null
  amount: number
}

export type Preview = {
  lines: EntitlementLine[]
  holders: number
  total: number
  /**
   * Commitments a call would pass, with what is called and what the fund's other confirmed calls
   * still expect of them: the call cannot be confirmed.
   */
  aboveCommitment: string[]
}

/** The name a holder goes by: a person's first names and last name, or a legal name. */
async function holderNamesIn(tx: Tx | Database, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = await tx
    .select({
      id: t.holder.id,
      first: t.person.firstNames,
      last: t.person.lastName,
      legal: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.holder.id, ids))
  return new Map(rows.map((r) => [r.id, r.legal ?? [r.first, r.last].filter(Boolean).join(' ')]))
}

/** The entitlements an amount makes, on the units held and the commitments of today. */
async function entitlementsFor(
  tx: Tx | Database,
  e: FundEvent,
  amount: EventAmount,
): Promise<Preview> {
  const lines: EntitlementLine[] = []
  const aboveCommitment: string[] = []
  const names = (ids: string[]) => holderNamesIn(tx, ids)
  if (amount.basis === 'per_unit') {
    const classes = await classesOf(tx, e)
    const decimals = new Map(classes.map((c) => [c.id, c.unitDecimals]))
    const positions =
      classes.length === 0
        ? []
        : await tx
            .select({
              holderId: t.position.holderId,
              shareClassId: t.position.shareClassId,
              unitsScaled: t.position.unitsScaled,
              direct:
                sql<number>`LEAST(${directUnits(t.position.holderId, t.position.shareClassId)}, ${t.position.unitsScaled})::bigint`.mapWith(
                  Number,
                ),
            })
            .from(t.position)
            .where(
              and(
                inArray(
                  t.position.shareClassId,
                  classes.map((c) => c.id),
                ),
                gt(t.position.unitsScaled, 0),
              ),
            )
    const named = await names([...new Set(positions.map((p) => p.holderId))])
    for (const p of positions) {
      const d = decimals.get(p.shareClassId) as number
      const direct = Math.max(0, p.direct)
      // Split by origin (open point 24 b), each part rounded to the cent on its own units.
      for (const [origin, units] of [
        ['advised', p.unitsScaled - direct],
        ['direct', direct],
      ] as const) {
        if (units <= 0) continue
        const cents = perUnitCents(units, d, amount.perUnit)
        if (cents <= 0) continue
        lines.push({
          holderId: p.holderId,
          holderName: named.get(p.holderId) ?? '',
          shareClassId: p.shareClassId,
          origin,
          unitsScaled: units,
          unitDecimals: d,
          commitmentId: null,
          commitmentAmount: null,
          calledBefore: null,
          amount: cents,
        })
      }
    }
  } else {
    const commitments = await tx
      .select()
      .from(t.commitment)
      .where(eq(t.commitment.fundId, e.fundId))
    const named = await names([...new Set(commitments.map((c) => c.holderId))])
    // What the fund's other calls, confirmed and not yet received, already ask of each commitment.
    const pending = new Map(
      (
        await tx
          .select({
            commitmentId: t.eventEntitlement.commitmentId,
            amount: sql<number>`sum(${t.eventEntitlement.amount})::bigint`,
          })
          .from(t.eventEntitlement)
          .innerJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
          .innerJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
          .where(
            and(
              eq(t.fundEvent.fundId, e.fundId),
              eq(t.fundEvent.kind, 'capital_call'),
              eq(t.fundEvent.status, 'confirmed'),
              sql`${t.payment.status}::text = 'expected'`,
            ),
          )
          .groupBy(t.eventEntitlement.commitmentId)
      ).map((r) => [r.commitmentId, Number(r.amount)]),
    )
    for (const c of commitments) {
      const cents = shareCents(c.committedAmount, amount.commitmentShareBp)
      if (cents <= 0) continue
      const before = c.calledAmount + (pending.get(c.id) ?? 0)
      if (before + cents > c.committedAmount) aboveCommitment.push(c.id)
      lines.push({
        holderId: c.holderId,
        holderName: named.get(c.holderId) ?? '',
        shareClassId: null,
        origin: null,
        unitsScaled: null,
        unitDecimals: null,
        commitmentId: c.id,
        commitmentAmount: c.committedAmount,
        calledBefore: before,
        amount: cents,
      })
    }
  }
  lines.sort(
    (a, b) =>
      a.holderName.localeCompare(b.holderName, 'fr') ||
      (a.origin ?? '').localeCompare(b.origin ?? '') ||
      a.amount - b.amount,
  )
  return {
    lines,
    holders: new Set(lines.map((l) => l.holderId)).size,
    total: lines.reduce((s, l) => s + l.amount, 0),
    aboveCommitment,
  }
}

async function eventFor(tx: Tx | Database, id: string, lock = false) {
  if (!isId(id)) return undefined
  const q = tx.select().from(t.fundEvent).where(eq(t.fundEvent.id, id))
  const [row] = lock ? await q.for('update') : await q
  return row
}

/** BO-82 « Confirmer », its preview: each holder's amount, from its units or its commitment. */
export async function previewConfirmation(
  db: Database,
  w: Writer,
  id: string,
  amountInput: unknown,
): Promise<Outcome<Preview>> {
  const refused = await manager(db, w)
  if (refused) return refused
  const e = await eventFor(db, id)
  if (!e) return notFound()
  if (e.kind === 'assembly' || e.status !== 'announced') return wrongStatus(e.status)
  const amount = checkedAmount(e.kind, amountInput)
  if (!amount.ok) return amount
  if (!amount.value) return invalid({ amount: 'required' })
  return ok(await entitlementsFor(db, e, amount.value))
}

/**
 * BO-82 « Confirmer »: the amount is set, one entitlement per holder with its payment (6.5: a
 * call, the transfer expected, whose instructions the holder reads; a distribution, a payment to
 * send, listed in BO-80 « Paiements à envoyer »), the notice filed in each holder's documents,
 * and the holders told.
 */
export async function confirmEvent(
  db: Database,
  w: Writer,
  id: string,
  input: { amount: unknown; noticeDocumentId?: string | null },
): Promise<Outcome<FundEvent>> {
  const refused = await manager(db, w)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const e = await eventFor(tx, id, true)
    if (!e) return notFound()
    if (e.kind === 'assembly' || e.status !== 'announced') return wrongStatus(e.status)
    const amount = checkedAmount(e.kind, input.amount)
    if (!amount.ok) return amount
    if (!amount.value) return invalid({ amount: 'required' })
    // The notice is required to confirm (BO-82): the one given now, or the one announced, still
    // the fund's published document. Generated from a template is a later step (lot 7).
    if (input.noticeDocumentId != null && !isId(input.noticeDocumentId))
      return invalid({ noticeDocumentId: 'unknown' })
    const noticeId = input.noticeDocumentId ?? e.noticeDocumentId
    if (!noticeId) return invalid({ noticeDocumentId: 'required' })
    const refusal = await noticeRefusal(tx, noticeId, e.fundId, e.shareClassId)
    if (refusal) return refusal
    await publishNotice(tx, noticeId, w.now)
    // The units and commitments of today: no position moves while the event is confirmed.
    await tx.execute(sql`LOCK TABLE ${t.position}, ${t.commitment} IN SHARE MODE`)
    const preview = await entitlementsFor(tx, e, amount.value)
    if (preview.lines.length === 0) return invalid({ amount: 'no_holder' })
    if (preview.aboveCommitment.length > 0) return invalid({ amount: 'above_commitment' })
    const [after] = await tx
      .update(t.fundEvent)
      .set({
        status: 'confirmed',
        ...amountColumns(amount.value),
        noticeDocumentId: noticeId,
        confirmedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.fundEvent.id, e.id))
      .returning()
    const short = e.id.slice(0, 8).toUpperCase()
    let n = 0
    for (const line of preview.lines) {
      n += 1
      const [ent] = await tx
        .insert(t.eventEntitlement)
        .values({
          fundEventId: e.id,
          holderId: line.holderId,
          shareClassId: line.shareClassId,
          origin: line.origin,
          unitsScaled: line.unitsScaled,
          commitmentId: line.commitmentId,
          commitmentAmount: line.commitmentAmount,
          amount: line.amount,
          createdAt: w.now,
        })
        .returning({ id: t.eventEntitlement.id })
      const paymentId = randomUUID()
      await tx.insert(t.payment).values({
        id: paymentId,
        entitlementId: (ent as { id: string }).id,
        direction: e.kind === 'capital_call' ? 'incoming' : 'outgoing',
        expectedAmount: line.amount,
        // An institutional holder pays a call by transfer only (foundations 9), to an IBAN of
        // its own, visibly fictitious, as a subscription's.
        method: 'transfer',
        dedicatedIban: e.kind === 'capital_call' ? dedicatedIbanOf(paymentId) : null,
        // Visibly of the demonstration, unique per entitlement.
        reference: `DEMO-${e.kind === 'capital_call' ? 'APPEL' : 'DISTRIB'}-${short}-${n}`,
        status: 'expected',
        createdAt: w.now,
        updatedAt: w.now,
      })
    }
    await fileNotice(tx, w, e, noticeId, preview.lines)
    await record(tx, w, {
      subjectType: 'fund_event',
      subjectId: e.id,
      action: 'fund_event.confirmed',
      before: { status: 'announced' },
      after: {
        status: 'confirmed',
        ...amountColumns(amount.value),
        holders: preview.holders,
        total: preview.total,
      },
    })
    await tell(tx, w, after as FundEvent, [...new Set(preview.lines.map((l) => l.holderId))])
    return ok(after as FundEvent)
  })
}

/**
 * The notice in each holder's documents (6.5): a personal copy of the fund's document, the same
 * file, read by the holder as its other documents are. A holder whose stake in the event is all
 * of her direct orders has her copy attached to one of them, so that her firm reads it as it
 * reads that order (open point 24 a): not while she hides her direct orders, read only after.
 * Each copy names the event (#660). Exported for its test, it checks again what `confirmEvent`
 * checked (the manager, a notice of the event's fund), so no other caller skips them, and it
 * files no copy for a holder with no entitlement in the event. `confirmEvent` passes the holders
 * it has just entitled, so there the last check never fails; a refusal throws and the
 * confirmation fails whole.
 */
export async function fileNotice(
  tx: Tx,
  w: Writer,
  given: Pick<FundEvent, 'id'>,
  documentId: string,
  lines: readonly Pick<EntitlementLine, 'holderId' | 'origin'>[],
) {
  if (await manager(tx, w)) throw new Error('a notice filed without the right to manage events')
  // The event as stored, not as the caller gives it: confirmed, once.
  const e = await eventFor(tx, given.id)
  if (e?.status !== 'confirmed') throw new Error(`notice of ${given.id}: no confirmed event`)
  if (await noticeRefusal(tx, documentId, e.fundId, e.shareClassId))
    throw new Error(`notice ${documentId} is not one of the event's fund`)
  const [doc] = await tx.select().from(t.document).where(eq(t.document.id, documentId))
  if (!doc) return
  const holderIds = [...new Set(lines.map((l) => l.holderId))]
  const entitled = new Set(
    holderIds.length === 0
      ? []
      : (
          await tx
            .selectDistinct({ holderId: t.eventEntitlement.holderId })
            .from(t.eventEntitlement)
            .where(
              and(
                eq(t.eventEntitlement.fundEventId, e.id),
                inArray(t.eventEntitlement.holderId, holderIds),
              ),
            )
        ).map((r) => r.holderId),
  )
  const outside = holderIds.filter((h) => !entitled.has(h))
  if (outside.length > 0) throw new Error(`notice of ${e.id} for a holder it does not concern`)
  const [filed] =
    holderIds.length === 0
      ? []
      : await tx
          .select({ id: t.document.id })
          .from(t.document)
          .where(and(eq(t.document.fundEventId, e.id), inArray(t.document.holderId, holderIds)))
          .limit(1)
  if (filed) throw new Error(`notice of ${e.id} already filed`)
  const allDirect = holderIds.filter((h) =>
    lines.filter((l) => l.holderId === h).every((l) => l.origin === 'direct'),
  )
  const directOrder = new Map(
    allDirect.length === 0
      ? []
      : (
          await tx
            .select({ holderId: t.subscription.holderId, id: t.subscription.id })
            .from(t.subscription)
            .where(
              and(
                inArray(t.subscription.holderId, allDirect),
                eq(t.subscription.fundId, e.fundId),
                eq(t.subscription.channel, 'direct'),
              ),
            )
            .orderBy(t.subscription.createdAt, t.subscription.id)
        ).map((r) => [r.holderId as string, r.id]),
  )
  for (const holderId of holderIds) {
    const [copy] = await tx
      .insert(t.document)
      .values({
        class: 'personal',
        category: doc.category,
        title: doc.title,
        fundId: doc.fundId,
        shareClassId: doc.shareClassId,
        holderId,
        subscriptionId: directOrder.get(holderId) ?? null,
        fundEventId: e.id,
        periodEnd: doc.periodEnd,
        language: doc.language,
        visibility: 'holder',
        storageKey: doc.storageKey,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        sha256: doc.sha256,
        pageCount: doc.pageCount,
        source: 'fund_event',
        uploadedBy: w.rights.userId,
        publishedAt: w.now,
        createdAt: w.now,
      })
      .returning({ id: t.document.id })
    await record(tx, w, {
      subjectType: 'document',
      subjectId: (copy as { id: string }).id,
      holderId,
      action: 'document.filed',
      after: { from: documentId },
    })
  }
}

/**
 * The class a call's operation is written on: the class its commitment's order subscribed, or
 * the fund's first class for a commitment entered without an order.
 */
async function callClass(tx: Tx, e: FundEvent, commitmentId: string | null) {
  if (commitmentId) {
    const [own] = await tx
      .select({ id: t.subscription.shareClassId })
      .from(t.commitment)
      .innerJoin(t.subscription, eq(t.subscription.id, t.commitment.subscriptionId))
      .where(and(eq(t.commitment.id, commitmentId), eq(t.subscription.fundId, e.fundId)))
    if (own?.id) return own.id
  }
  const [first] = await tx
    .select({ id: t.shareClass.id })
    .from(t.shareClass)
    .where(eq(t.shareClass.fundId, e.fundId))
    .orderBy(t.shareClass.code)
    .limit(1)
  if (!first) throw new Error(`fund ${e.fundId} has no share class`)
  return first.id
}

/**
 * Written to the ledger once an entitlement is paid: a call paid in, which raises what its
 * commitment has called; a distribution received.
 */
async function writeOperation(
  tx: Tx,
  w: Writer,
  e: FundEvent,
  ent: typeof t.eventEntitlement.$inferSelect,
) {
  const shareClassId =
    ent.shareClassId ??
    (e.kind === 'capital_call' ? await callClass(tx, e, ent.commitmentId) : null) ??
    e.shareClassId
  if (!shareClassId) throw new Error(`event ${e.id} has no share class`)
  // A distribution is one line of the ledger per holder and class, whatever the origin of its
  // units: the reads give its amount per unit from the units held, and a firm its share of it.
  if (e.kind === 'distribution') {
    const [written] = await tx
      .select({ operationId: t.eventEntitlement.operationId })
      .from(t.eventEntitlement)
      .where(
        and(
          eq(t.eventEntitlement.fundEventId, e.id),
          eq(t.eventEntitlement.holderId, ent.holderId),
          eq(t.eventEntitlement.shareClassId, shareClassId),
          isNotNull(t.eventEntitlement.operationId),
        ),
      )
      .limit(1)
    if (written?.operationId) {
      await tx
        .update(t.operation)
        .set({ amount: sql`${t.operation.amount} + ${ent.amount}` })
        .where(eq(t.operation.id, written.operationId))
      await tx
        .update(t.eventEntitlement)
        .set({ operationId: written.operationId })
        .where(eq(t.eventEntitlement.id, ent.id))
      return
    }
  }
  const valueDate = parisDay(w.now)
  const issued =
    e.kind === 'capital_call' ? await callUnits(tx, shareClassId, ent.amount, valueDate) : null
  const [op] = await tx
    .insert(t.operation)
    .values({
      holderId: ent.holderId,
      shareClassId,
      type: e.kind === 'capital_call' ? 'capital_call' : 'distribution',
      unitsScaled: issued?.unitsScaled ?? 0,
      amount: ent.amount,
      currency: ent.currency,
      navValue: issued?.nav ?? null,
      valueDate,
      createdAt: w.now,
    })
    .returning({ id: t.operation.id })
  if (issued && issued.unitsScaled > 0) {
    await tx
      .insert(t.position)
      .values({
        holderId: ent.holderId,
        shareClassId,
        unitsScaled: issued.unitsScaled,
        cost: ent.amount,
      })
      .onConflictDoUpdate({
        target: [t.position.holderId, t.position.shareClassId],
        set: {
          unitsScaled: sql`${t.position.unitsScaled} + ${issued.unitsScaled}`,
          cost: sql`${t.position.cost} + ${ent.amount}`,
          updatedAt: w.now,
        },
      })
  }
  await tx
    .update(t.eventEntitlement)
    .set({ operationId: (op as { id: string }).id })
    .where(eq(t.eventEntitlement.id, ent.id))
  if (e.kind === 'capital_call' && ent.commitmentId) {
    await tx
      .update(t.commitment)
      .set({ calledAmount: sql`${t.commitment.calledAmount} + ${ent.amount}` })
      .where(eq(t.commitment.id, ent.commitmentId))
  }
}

/**
 * The units a call's amount buys at the NAV of its class in force on its day (foundations 4.4:
 * the residual value of a commitment is its units held × the last NAV), as centralisation issues
 * an order's (6.1); none while the class has no NAV yet.
 */
async function callUnits(tx: Tx, shareClassId: string, amount: number, day: string) {
  const [cls] = await tx
    .select({ decimals: t.shareClass.unitDecimals })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, shareClassId))
  const [price] = await tx
    .select({ value: t.nav.value })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, shareClassId), lte(t.nav.date, day)))
    .orderBy(desc(t.nav.date))
    .limit(1)
    .for('share')
  if (!cls || !price) return null
  return {
    unitsScaled: unitsFor(amount, cls.decimals, toMicro(price.value)).unitsScaled,
    nav: price.value,
  }
}

/**
 * BO-82 « Payer la distribution »: every payment still to send is sent (simulated) and its
 * operation written; the distribution is paid.
 */
export async function payDistribution(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<FundEvent>> {
  const refused = await manager(db, w)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const e = await eventFor(tx, id, true)
    if (!e) return notFound()
    if (e.kind !== 'distribution' || e.status !== 'confirmed') return wrongStatus(e.status)
    const rows = await tx
      .select({ ent: t.eventEntitlement, payment: t.payment })
      .from(t.eventEntitlement)
      .innerJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
      .where(eq(t.eventEntitlement.fundEventId, e.id))
      .for('update')
    for (const { ent, payment } of rows) {
      if (payment.status !== 'expected') continue
      await send(tx, w, e, ent, payment)
    }
    await closeWhenSettled(tx, w, e, 'sent')
    return ok((await eventFor(tx, e.id)) as FundEvent)
  })
}

async function send(
  tx: Tx,
  w: Writer,
  e: FundEvent,
  ent: typeof t.eventEntitlement.$inferSelect,
  payment: typeof t.payment.$inferSelect,
) {
  const [after] = await tx
    .update(t.payment)
    .set({ status: 'sent', sentAt: w.now, updatedAt: w.now })
    .where(eq(t.payment.id, payment.id))
    .returning()
  await record(tx, w, {
    subjectType: 'payment',
    subjectId: payment.id,
    holderId: ent.holderId,
    action: 'payment.sent',
    before: { status: 'expected' },
    after: { status: 'sent', amount: payment.expectedAmount },
  })
  await writeOperation(tx, w, e, ent)
  return after as typeof t.payment.$inferSelect
}

/**
 * BO-80 « Simuler l'envoi »: an outgoing payment of a distribution sent (simulated), its operation
 * written; once every payment of the distribution is sent, it is paid. A retrocession statement's
 * payment (#430) is sent by BO-84's « Payer » (`payStatement`), which checks the right of the run,
 * the statement « Approuvé » and the firm's account checked, sends that payment and pays its
 * statement in the same transaction: one path for both screens.
 */
export async function sendPayment(
  db: Database,
  w: Writer,
  paymentId: string,
): Promise<Outcome<typeof t.payment.$inferSelect>> {
  const refused = await manager(db, w)
  if (refused) return refused
  if (!isId(paymentId)) return notFound()
  const [own] = await db
    .select({ statementId: t.payment.retroStatementId, operationId: t.payment.operationId })
    .from(t.payment)
    .where(eq(t.payment.id, paymentId))
  if (own?.operationId) return sendRedemptionPayment(db, w, paymentId)
  if (own?.statementId) {
    const paid = await payStatement(db, w, own.statementId)
    if (!paid.ok) return paid
    // A statement has one payment at most (`payment_retro_statement_key`): this one left.
    const [after] = await db.select().from(t.payment).where(eq(t.payment.id, paymentId))
    return ok(after as typeof t.payment.$inferSelect)
  }
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select({ payment: t.payment, ent: t.eventEntitlement })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
      .where(eq(t.payment.id, paymentId))
      .for('update')
    if (!row) return notFound()
    const e = await eventFor(tx, row.ent.fundEventId, true)
    if (e?.kind !== 'distribution') return notFound()
    if (e.status !== 'confirmed') return wrongStatus(e.status)
    if (row.payment.status !== 'expected') return wrongStatus(row.payment.status)
    const after = await send(tx, w, e, row.ent, row.payment)
    await closeWhenSettled(tx, w, e, 'sent')
    return ok(after)
  })
}

/**
 * A redemption executed (BO-83) pays its holder: « Simuler l'envoi » marks its payment sent. Its
 * ledger line was written at the execution; nothing else changes.
 */
async function sendRedemptionPayment(
  db: Database,
  w: Writer,
  paymentId: string,
): Promise<Outcome<typeof t.payment.$inferSelect>> {
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select({ payment: t.payment, holderId: t.redemptionRequest.holderId })
      .from(t.payment)
      .innerJoin(t.redemptionRequest, eq(t.redemptionRequest.operationId, t.payment.operationId))
      .where(and(eq(t.payment.id, paymentId), eq(t.payment.direction, 'outgoing')))
      .for('update')
    if (!row) return notFound()
    if (row.payment.status !== 'expected') return wrongStatus(row.payment.status)
    const [after] = await tx
      .update(t.payment)
      .set({ status: 'sent', sentAt: w.now, updatedAt: w.now })
      .where(eq(t.payment.id, paymentId))
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: paymentId,
      holderId: row.holderId,
      action: 'payment.sent',
      before: { status: 'expected' },
      after: { status: 'sent', amount: row.payment.expectedAmount },
    })
    return ok(after as typeof t.payment.$inferSelect)
  })
}

/** Paid once every payment of the event is matched (a call) or sent (a distribution). */
async function closeWhenSettled(tx: Tx, w: Writer, e: FundEvent, settled: 'matched' | 'sent') {
  const [open] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(t.payment)
    .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
    .where(
      and(eq(t.eventEntitlement.fundEventId, e.id), sql`${t.payment.status}::text <> ${settled}`),
    )
  if ((open?.n ?? 0) === 0) await close(tx, w, e, 'paid')
}

async function close(tx: Tx, w: Writer, e: FundEvent, status: 'paid' | 'held') {
  const [after] = await tx
    .update(t.fundEvent)
    .set({ status, closedAt: w.now, updatedAt: w.now })
    .where(eq(t.fundEvent.id, e.id))
    .returning()
  await record(tx, w, {
    subjectType: 'fund_event',
    subjectId: e.id,
    action: `fund_event.${status}`,
    before: { status: e.status },
    after: { status },
  })
  return after as FundEvent
}

/** An assembly ends as « Tenue ». */
export async function holdAssembly(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<FundEvent>> {
  const refused = await manager(db, w)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const e = await eventFor(tx, id, true)
    if (!e) return notFound()
    if (e.kind !== 'assembly' || e.status !== 'announced') return wrongStatus(e.status)
    // Held once its day has come (D3 frame 112: offered once « La date est passée »).
    if (e.dueDate > parisDay(w.now)) return invalid({ dueDate: 'not_yet' })
    // Its vote is closed first (D3 v145 `BO-82-resultat`: « Le vote est clos et la date est
    // passée »): no assembly is held while its holders can still vote.
    const [vote] = await tx
      .select()
      .from(t.consultation)
      .where(and(eq(t.consultation.fundEventId, e.id), eq(t.consultation.status, 'open')))
    if (vote && stateOf(vote, w.now) !== 'closed') return invalid({ vote: 'not_closed' })
    return ok(await close(tx, w, e, 'held'))
  })
}

/**
 * A call's transfer, as the bank's connector would bring it (BO-80 « Simuler un virement reçu »
 * for a call), by whoever manages the event: received from the holder for the amount expected,
 * and matched. Once every payment
 * of the call is matched, the call is paid and its operations are written.
 */
export async function simulateCallPayment(
  db: Database,
  w: Writer,
  paymentId: string,
): Promise<Outcome<typeof t.payment.$inferSelect>> {
  const refused = await manager(db, w)
  if (refused) return refused
  if (!isId(paymentId)) return notFound()
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select({ payment: t.payment, ent: t.eventEntitlement })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
      .where(eq(t.payment.id, paymentId))
      .for('update')
    if (!row) return notFound()
    const e = await eventFor(tx, row.ent.fundEventId, true)
    if (e?.kind !== 'capital_call') return notFound()
    if (e.status !== 'confirmed') return wrongStatus(e.status)
    if (row.payment.status !== 'expected') return wrongStatus(row.payment.status)
    const holder = { name: (await holderNamesIn(tx, [row.ent.holderId])).get(row.ent.holderId) }
    const [after] = await tx
      .update(t.payment)
      .set({
        status: 'matched',
        receivedAmount: row.payment.expectedAmount,
        payerName: holder?.name ?? null,
        receivedAt: w.now,
        matchedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.payment.id, paymentId))
      .returning()
    await record(tx, w, {
      subjectType: 'payment',
      subjectId: paymentId,
      holderId: row.ent.holderId,
      action: 'payment.matched',
      before: { status: 'expected' },
      after: { status: 'matched', receivedAmount: row.payment.expectedAmount },
    })
    await writeOperation(tx, w, e, row.ent)
    await closeWhenSettled(tx, w, e, 'matched')
    return ok(after as typeof t.payment.$inferSelect)
  })
}

/**
 * BO-82 « Annuler », with a reason, while no payment has moved: its payments still expected are
 * cancelled. The reading D3 draws (« Aucun n'est parti »; « Une distribution payée ne s'annule
 * plus »), the most prudent one, coded under the design freeze of 29 November 2026: money that
 * left or came in is never moved back by a cancellation. A cancelled event is not reopened.
 */
export async function cancelEvent(
  db: Database,
  w: Writer,
  id: string,
  reason: unknown,
): Promise<Outcome<FundEvent>> {
  const refused = await manager(db, w)
  if (refused) return refused
  if (typeof reason !== 'string' || reason.trim() === '' || reason.trim().length > 500)
    return invalid({ reason: reason == null || reason === '' ? 'required' : 'invalid' })
  return atomically(db, async (tx) => {
    const e = await eventFor(tx, id, true)
    if (!e) return notFound()
    if (e.status !== 'announced' && e.status !== 'confirmed') return wrongStatus(e.status)
    const rows = await tx
      .select({ payment: t.payment, ent: t.eventEntitlement })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
      .where(eq(t.eventEntitlement.fundEventId, e.id))
      .for('update')
    if (rows.some((r) => r.payment.status !== 'expected'))
      return invalid({ event: 'payments_moved' })
    for (const { payment, ent } of rows) {
      await tx
        .update(t.payment)
        .set({ status: 'cancelled', updatedAt: w.now })
        .where(eq(t.payment.id, payment.id))
      await record(tx, w, {
        subjectType: 'payment',
        subjectId: payment.id,
        holderId: ent.holderId,
        action: 'payment.cancelled',
        before: { status: 'expected' },
        after: { status: 'cancelled' },
      })
    }
    const [after] = await tx
      .update(t.fundEvent)
      .set({
        status: 'cancelled',
        cancelledAt: w.now,
        cancelledBy: w.rights.userId,
        cancelReason: reason.trim(),
        updatedAt: w.now,
      })
      .where(eq(t.fundEvent.id, e.id))
      .returning()
    await record(tx, w, {
      subjectType: 'fund_event',
      subjectId: e.id,
      action: 'fund_event.cancelled',
      before: { status: e.status },
      after: { status: 'cancelled', payments: rows.length },
      reason: reason.trim(),
    })
    // An assembly's vote ends with it (INV-28): drafted or open, no one votes on it any more.
    const votes = await tx
      .update(t.consultation)
      .set({ status: 'cancelled', cancelledAt: w.now, updatedAt: w.now })
      .where(
        and(
          eq(t.consultation.fundEventId, e.id),
          inArray(t.consultation.status, ['draft', 'open']),
        ),
      )
      .returning({ id: t.consultation.id, status: t.consultation.status })
    for (const vote of votes)
      await record(tx, w, {
        subjectType: 'consultation',
        subjectId: vote.id,
        action: 'consultation.cancelled',
        after: { status: 'cancelled' },
        reason: reason.trim(),
      })
    const entitled = [...new Set(rows.map((r) => r.ent.holderId))]
    const holders = entitled.length > 0 ? entitled : await holdersOf(tx, e)
    await tell(tx, w, after as FundEvent, holders)
    return ok(after as FundEvent)
  })
}

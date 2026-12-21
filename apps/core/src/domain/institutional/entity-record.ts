import { and, asc, desc, eq, inArray, isNotNull, isNull, max, or, sql } from 'drizzle-orm'
import { authorize, type Rights, readsSensitive } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import type { Address } from '../db/schema'
import * as t from '../db/schema'
import { categoryOf } from '../files/category'
import { type Ownership, ownershipOf } from '../files/ownership'
import { type Officer, type RegisterRow, registersOf, type Seat } from '../files/registers'
import { isUuid } from '../files/screening'
import { notFound, type Outcome, ok } from '../outcome'
import { ruleRemoved } from './entity-persons'
import { getTeam, type TeamMember } from './team'
import { contactOf } from './tunnel'

/**
 * BO-33 « Fiche entité » (back-office PRD, section 4; D3 v92 `BO-33-entite`, v226
 * `BO-33-entite-etats`): an LP entity as every staff role reads it, read only. Its head (the
 * file's status and since when, the next review, the screening as the role may read it, the
 * channel, the group and its 1vest contact, the signature rule); « Identité » as the company
 * register answered at the file's sending, or as declared; « Détention et contrôle », drawn only
 * once compliance validated it (a graph still in review could mislead: its counts instead);
 * « Personnes et rôles », each person tied to the entity by a function, an ownership or a right,
 * with that right and the powers compliance accepted. The regulated status and the investor
 * category are compliance's decisions in BO-42, shown here as they stand.
 */

export type EntityRecordFile = {
  id: string
  status: string
  /** When the file reached its status (« En revue depuis le … »); null to a role without `file.read`. */
  since: string | null
  /** Who decided it (approved, refused), or who has it in review; null otherwise. */
  by: string | null
  nextReviewAt: string | null
  /** Items asked of the team and still open (« 2 éléments demandés à l'équipe »). */
  asked: number
}

export type EntityRecordScreening =
  | { state: 'never' }
  | { state: 'clear'; at: string }
  /** Compliance reads the count of matches to review; other roles only that a review runs. */
  | { state: 'review'; at: string; hits: number | null; first: string | null }

export type EntityRecordIdentity = {
  /** `register`: the company register answered at the sending; `not_found`: it holds no such company. */
  source: 'register' | 'not_found' | 'declared'
  consultedAt: string | null
  registrationNumber: string | null
  legalName: string | null
  legalForm: string | null
  seat: Seat | null
  /** In cents. */
  shareCapital: number | null
  officers: Officer[]
  /** The simulated register of beneficial owners' names (rule 9). */
  beneficialOwners: string[]
}

export type EntityRecordOwnership =
  /** A role without `file.read` (sales, admin): the ownership is the file's (BO-42). */
  | { state: 'hidden' }
  | { state: 'validated'; validatedAt: string | null; view: DrawnOwnership }
  | { state: 'pending'; proposed: number; declared: number }
  | { state: 'empty' }

/**
 * The validated graph as every staff role may read it: the nodes and the drawn links, the
 * beneficial owners retained and their chains. What BO-42 adds for compliance (sources, who
 * decided, reasons, refusals, reports) is left out: `files/{id}/ownership` is compliance's alone.
 */
export type DrawnOwnership = Awaited<ReturnType<typeof withRecords>>

const DRAWN = new Set([
  'owns_capital',
  'usufruct',
  'bare_ownership',
  'owns_voting_rights',
  'controls',
])

const retained = (b: Ownership['beneficialOwners'][number]) =>
  (b.decision === 'confirmed' || b.decision === 'other_means') && !b.reopened

export function drawnOf(o: Ownership) {
  const links = o.links.filter((l) => DRAWN.has(l.type))
  const owners = o.beneficialOwners.filter(retained)
  // Only who the drawing shows: the ends of the drawn links, and an owner by other means.
  const shown = new Set([
    o.subject,
    ...links.flatMap((l) => [l.from, l.to]),
    ...owners.filter((b) => b.decision === 'other_means').map((b) => b.personId),
  ])
  return {
    subject: o.subject,
    nodes: o.nodes.filter((n) => shown.has(n.id)),
    links: links.map((l) => ({
      id: l.id,
      from: l.from,
      to: l.to,
      type: l.type,
      percentBp: l.percentBp,
      status: l.status,
      proposedBy: null,
      validatedAt: l.validatedAt,
      source: null,
      validatedBy: null,
      corrected: null,
      reopens: [],
      added: null,
      declared: null,
      refused: null,
      correctedByClient: null,
    })),
    beneficialOwners: owners.map((b) => ({
      personId: b.personId,
      name: b.name,
      path: b.path,
      sharePercentBp: b.sharePercentBp,
      decision: b.decision,
      reopened: null,
    })),
    pending: [],
    linkReports: [],
    entityStatuses: [],
    open: { links: 0, owners: 0 },
  }
}

/**
 * Each node of the drawing with the holder it is, when it is one (« Chaque élément ouvre sa
 * fiche », D3 v92): an entity's or a person's own record in the back office. Where an
 * organisation or a person is several holders, the first created opens.
 */
export async function withRecords(db: Database, view: ReturnType<typeof drawnOf>) {
  const ids = view.nodes.map((n) => n.id).filter((id) => id !== view.subject)
  const rows = ids.length
    ? await db
        .select({ id: t.holder.id, org: t.holder.organisationId, person: t.holder.personId })
        .from(t.holder)
        .where(
          or(
            and(eq(t.holder.type, 'legal_entity'), inArray(t.holder.organisationId, ids)),
            and(eq(t.holder.type, 'person'), inArray(t.holder.personId, ids)),
          ),
        )
        .orderBy(asc(t.holder.createdAt), asc(t.holder.id))
    : []
  const holderOf = new Map<string, string>()
  for (const r of rows) {
    const key = r.org ?? r.person
    if (key && !holderOf.has(key)) holderOf.set(key, r.id)
  }
  return {
    ...view,
    nodes: view.nodes.map((n) => ({ ...n, holderId: holderOf.get(n.id) ?? null })),
  }
}

export type EntityRecordPerson = {
  personId: string
  name: string
  civility: string | null
  /** Officer roles (`president`, `chief_executive`, …), from the register or the declaration. */
  functions: string[]
  /** What the person does, as their invitation named it (« Directeur financier »). */
  position: string | null
  /** A legal representative whose powers compliance accepted (« représentant légal »). */
  representative: boolean
  /** A beneficial owner retained by compliance, in basis points, and the entity it holds through. */
  owner: { shareBp: number | null; via: string | null } | null
  /** The person's rights that reach the entity, broadest first. */
  access: {
    scope: 'client_group' | 'holder' | 'subscription'
    reference: string | null
    role: string
    endsAt: string | null
  }[]
  /** The signing powers compliance accepted on this entity, and on which document. */
  powers: { validatedAt: string | null; document: string | null } | null
}

export type EntityRecord = {
  holder: {
    id: string
    name: string
    legalForm: string | null
    seat: Seat | null
    channel: string
    group: { id: string; name: string } | null
    contact: { name: string } | null
    household: {
      id: string
      name: string | null
      firm: string | null
      adviser: string | null
      /** Each member opens their own record (BO-31, D3 v239 8). */
      members: { holderId: string; name: string }[]
      companies: string[]
    } | null
    /**
     * The signature rule, to a role that reads the file (D3 v239 7); under a delegation, the
     * delegate whose signing power compliance accepted (BO-42 block 4), else null (v239 3).
     */
    signature: { rule: string; limit: number | null; delegate: string | null } | null
    /** BO-42 block 5's decisions, read only. */
    regulated: {
      value: string
      decision: 'confirmed' | 'to_confirm' | 'not_retained'
      by: string | null
      at: string | null
    } | null
    category: { value: string; at: string | null } | null
  }
  file: EntityRecordFile | null
  /** Null to a role without `file.read` (sales, admin). */
  screening: EntityRecordScreening | null
  identity: EntityRecordIdentity
  ownership: EntityRecordOwnership
  people: EntityRecordPerson[]
}

const iso = (d: Date | string | null | undefined) =>
  d === null || d === undefined ? null : new Date(d).toISOString()

const seatOf = (a: Address | null | undefined): Seat | null =>
  a?.city ? { city: a.city, country: a.country ?? 'FR' } : null

const rowValue = (
  rows: readonly Pick<RegisterRow, 'element' | 'declared' | 'registered'>[],
  element: string,
  side: 'declared' | 'registered',
) => rows.find((r) => r.element === element)?.[side] ?? null

const BREADTH = { client_group: 0, holder: 1, subscription: 2 } as const

export async function getEntityRecord(
  db: Database,
  rights: Rights,
  holderId: string,
  now = new Date(),
): Promise<Outcome<EntityRecord>> {
  if (rights.audience !== 'backoffice' || !isUuid(holderId)) return notFound()
  const allowed = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!allowed.allowed) return notFound()
  const [row] = await db
    .select({
      holder: t.holder,
      org: t.organisation,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.id, holderId), eq(t.holder.type, 'legal_entity')))
  if (!row) return notFound()
  const { holder, org } = row
  const compliance = readsSensitive(rights)
  const [file] = await db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  // D3 v92 and v226 draw the record for the middle office and compliance, who read the file:
  // the rest of the staff reads its status alone (auth ADR), with the declared identity, and
  // none of the screening, the registers, the ownership or compliance's decisions. The file's
  // read right also traces the staff read, as any other read of a file.
  // With no file yet, the role decides alone (D3 v239 7: sales see no screening, no ownership).
  const reads = file
    ? (await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })).allowed
    : rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.read'))

  const names = async (ids: (string | null | undefined)[]) => {
    const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))]
    if (wanted.length === 0) return new Map<string, string>()
    const rows = await db
      .select({ id: t.appUser.id, name: t.appUser.displayName })
      .from(t.appUser)
      .where(inArray(t.appUser.id, wanted))
    return new Map(rows.map((r) => [r.id, r.name]))
  }

  // The group and its contact, or the household of an adviser's company.
  const [group] = holder.clientGroupId
    ? await db
        .select({ id: t.organisation.id, name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.clientGroupId))
    : []
  const contact = group ? await contactOf(db, group.id) : null
  const household = holder.householdId ? await householdOf(db, holder.householdId) : null

  // The file's head.
  const recordFile = !file
    ? null
    : reads
      ? await fileHead(db, file)
      : { id: file.id, status: file.status, since: null, by: null, nextReviewAt: null, asked: 0 }

  // The screening: its last run on the file, and the matches still to review.
  const screening: EntityRecordScreening | null = !reads
    ? null
    : !file
      ? { state: 'never' }
      : await screeningOf(db, (file as { id: string }).id, compliance)

  // Identity, from the registers at the sending, else the declaration.
  const registers = file && reads ? await registersOf(db, file, now) : null
  const identity: EntityRecordIdentity = registers?.consultedAt
    ? registers.found === false
      ? {
          source: 'not_found',
          consultedAt: iso(registers.consultedAt),
          registrationNumber: registers.registrationNumber ?? org.registrationNumber,
          legalName:
            (rowValue(registers.rows, 'legal_name', 'declared') as string) ?? org.legalName,
          legalForm:
            (rowValue(registers.rows, 'legal_form', 'declared') as string) ?? org.legalForm,
          seat: (rowValue(registers.rows, 'seat', 'declared') as Seat) ?? seatOf(org.address),
          shareCapital: null,
          officers: [],
          beneficialOwners: [],
        }
      : {
          source: 'register',
          consultedAt: iso(registers.consultedAt),
          registrationNumber: registers.registrationNumber ?? org.registrationNumber,
          legalName: (rowValue(registers.rows, 'legal_name', 'registered') as string) ?? null,
          legalForm: (rowValue(registers.rows, 'legal_form', 'registered') as string) ?? null,
          seat: rowValue(registers.rows, 'seat', 'registered') as Seat | null,
          shareCapital: rowValue(registers.rows, 'share_capital', 'registered') as number | null,
          officers: (rowValue(registers.rows, 'officers', 'registered') as Officer[]) ?? [],
          beneficialOwners: (
            (rowValue(registers.rows, 'beneficial_owners', 'registered') as
              | { name: string }[]
              | null) ?? []
          ).map((p) => p.name),
        }
    : {
        source: 'declared',
        consultedAt: null,
        registrationNumber: org.registrationNumber,
        legalName: org.legalName,
        legalForm: org.legalForm,
        seat: seatOf(org.address),
        shareCapital: null,
        officers:
          (registers ? (rowValue(registers.rows, 'officers', 'declared') as Officer[]) : null) ??
          [],
        beneficialOwners: [],
      }

  // Ownership: drawn once validated, counted while it waits.
  const full = file && reads ? await ownershipOf(db, file, now) : null
  const graphLinks = full?.links.filter((l) => DRAWN.has(l.type)) ?? []
  const ownership: EntityRecordOwnership = !reads
    ? { state: 'hidden' }
    : !full || graphLinks.length === 0
      ? { state: 'empty' }
      : graphLinks.some((l) => l.status !== 'validated')
        ? {
            state: 'pending',
            proposed: graphLinks.filter((l) => l.status === 'proposed' && !l.declared).length,
            declared: graphLinks.filter((l) => l.status !== 'validated' && l.declared).length,
          }
        : {
            state: 'validated',
            validatedAt:
              graphLinks
                .map((l) => l.validatedAt)
                .filter((d): d is string => Boolean(d))
                .sort()
                .at(-1) ?? null,
            view: await withRecords(db, drawnOf(full)),
          }

  // People: officers, retained beneficial owners, and every right that reaches the entity.
  const people = new Map<string, EntityRecordPerson>()
  const person = (id: string, name: string, civility: string | null = null) => {
    const found = people.get(id)
    if (found) return found
    const made: EntityRecordPerson = {
      personId: id,
      name,
      civility,
      functions: [],
      position: null,
      representative: false,
      owner: null,
      access: [],
      powers: null,
    }
    people.set(id, made)
    return made
  }
  for (const o of identity.officers) {
    const p = person(o.personId, o.name, o.civility ?? null)
    if (!p.functions.includes(o.role)) p.functions.push(o.role)
  }
  if (ownership.state === 'validated' && full) {
    const orgName = new Map(
      full.nodes.filter((n) => n.kind === 'organisation').map((n) => [n.id, n.name]),
    )
    for (const b of full.beneficialOwners) {
      if (!retained(b)) continue
      const first = full.links.find((l) => l.id === b.path[0])
      const via = first && first.to !== full.subject ? (orgName.get(first.to) ?? null) : null
      person(b.personId, b.name ?? '').owner = { shareBp: b.sharePercentBp, via }
    }
  }
  const team = group ? await getTeam(db, rights, group.id, now) : null
  const members: TeamMember[] = team?.ok ? team.value.members : []
  const subsOfHolder = new Set(
    (team?.ok ? team.value.entities.find((e) => e.holderId === holderId)?.subscriptions : [])?.map(
      (s) => s.id,
    ) ?? [],
  )
  const reaching = members.filter(
    (m) =>
      m.user.personId &&
      (m.scope.kind === 'client_group' ||
        (m.scope.kind === 'holder' && m.scope.id === holderId) ||
        (m.scope.kind === 'subscription' && subsOfHolder.has(m.scope.id))),
  )
  const subIds = reaching.filter((m) => m.scope.kind === 'subscription').map((m) => m.scope.id)
  const refs = subIds.length
    ? new Map(
        (
          await db
            .select({ id: t.subscription.id, reference: t.subscription.reference })
            .from(t.subscription)
            .where(inArray(t.subscription.id, subIds))
        ).map((s) => [s.id, s.reference]),
      )
    : new Map<string, string | null>()
  const powerDocs = reaching.flatMap((m) =>
    m.powers
      .filter((p) => p.holderId === holderId && p.documentId)
      .map((p) => p.documentId as string),
  )
  const docTitles = powerDocs.length
    ? new Map(
        (
          await db
            .select({ id: t.document.id, title: t.document.title })
            .from(t.document)
            .where(inArray(t.document.id, powerDocs))
        ).map((d) => [d.id, d.title]),
      )
    : new Map<string, string>()
  const personRows = reaching.length
    ? await db
        .select({ id: t.person.id, civility: t.person.civility })
        .from(t.person)
        .where(
          inArray(
            t.person.id,
            reaching.map((m) => m.user.personId as string),
          ),
        )
    : []
  const civilities = new Map(personRows.map((r) => [r.id, r.civility]))
  for (const m of reaching) {
    const id = m.user.personId as string
    const p = person(id, m.user.name, civilities.get(id) ?? null)
    if (!p.civility) p.civility = civilities.get(id) ?? null
    if (!p.position) p.position = m.position
    p.access.push({
      scope: m.scope.kind,
      reference: m.scope.kind === 'subscription' ? (refs.get(m.scope.id) ?? null) : null,
      role: m.role,
      endsAt: iso(m.endsAt),
    })
    const power = m.powers.find((pw) => pw.holderId === holderId && pw.validatedAt)
    if (power?.type === 'legal_representative' && reads) p.representative = true
    if (power && !p.powers && reads)
      p.powers = {
        validatedAt: iso(power.validatedAt),
        document: power.documentId ? (docTitles.get(power.documentId) ?? null) : null,
      }
  }
  for (const p of people.values()) p.access.sort((a, b) => BREADTH[a.scope] - BREADTH[b.scope])
  // Officers first, then owners, then the others; by name within each.
  const rank = (p: EntityRecordPerson) => (p.functions.length ? 0 : p.owner ? 1 : 2)
  const shownPeople = [...people.values()].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr'),
  )

  // Block 5's decisions.
  const category = file && reads ? await categoryOf(db, file) : null
  const decidedNames = await names([category?.regulatedStatus?.decidedBy ?? null])
  const regulated = category?.regulatedStatus
    ? {
        value: category.regulatedStatus.value,
        decision: category.regulatedStatus.decision,
        // Who decided is compliance's to read (auth ADR: deciders tell the level).
        by:
          compliance && category.regulatedStatus.decidedBy
            ? (decidedNames.get(category.regulatedStatus.decidedBy) ?? null)
            : null,
        at: iso(category.regulatedStatus.decidedAt),
      }
    : null

  return ok({
    holder: {
      id: holder.id,
      name: org.legalName,
      legalForm: org.legalForm,
      seat: seatOf(org.address),
      channel: holder.channelOfOrigin,
      group: group ?? null,
      contact: contact ? { name: contact.name } : null,
      household,
      signature: reads
        ? {
            rule: holder.signatureRule,
            limit: holder.signatureLimit,
            delegate:
              holder.signatureRule === 'delegation'
                ? await delegateOf(db, holder.id, org.id, holder.signatureRulePeople, now)
                : null,
          }
        : null,
      regulated,
      category: category?.retained
        ? { value: category.retained.value, at: category.retained.at }
        : holder.mifidClass && reads
          ? { value: holder.mifidClass, at: null }
          : null,
    },
    file: recordFile,
    screening,
    identity,
    ownership,
    people: shownPeople,
  })
}

/** The status's date and who: the decision's for a decided file, the reviewer's in review. */
async function fileHead(
  db: Database,
  file: typeof t.investorFile.$inferSelect,
): Promise<EntityRecordFile> {
  const [last] = await db
    .select({ at: t.timelineEvent.occurredAt, by: t.timelineEvent.actorUserId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        sql`${t.timelineEvent.after} ->> 'status' = ${file.status}`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  // At the enhanced level the file is approved by the second look: the history's approver, as
  // `redactFile` gives every other read (auth ADR).
  const approvedAt = file.secondLookAt ?? file.approvedAt
  const approvedBy = file.secondLookBy ?? file.approvedBy
  const at = file.status === 'approved' && approvedAt ? approvedAt : (last?.at ?? file.updatedAt)
  const decider = file.status === 'approved' ? (approvedBy ?? last?.by) : last?.by
  const [named] = decider
    ? await db
        .select({ name: t.appUser.displayName, audience: t.appUser.audience })
        .from(t.appUser)
        .where(eq(t.appUser.id, decider))
    : []
  const [open] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.request)
    .where(and(eq(t.request.investorFileId, file.id), eq(t.request.status, 'open')))
  return {
    id: file.id,
    status: file.status,
    since: new Date(at).toISOString(),
    by: named?.name ?? null,
    nextReviewAt: iso(file.nextReviewAt),
    asked: open?.n ?? 0,
  }
}

async function screeningOf(
  db: Database,
  fileId: string,
  compliance: boolean,
): Promise<EntityRecordScreening> {
  const [last] = await db
    .select({ at: max(t.screeningRun.ranAt) })
    .from(t.screeningRun)
    .where(eq(t.screeningRun.investorFileId, fileId))
  if (!last?.at) return { state: 'never' }
  const [pending] = await db
    .select({
      n: sql<number>`count(*)::int`,
      // The strongest match first, as the review list orders them.
      first: sql<
        string | null
      >`(array_agg(${t.screeningHit.id}::text order by ${t.screeningHit.scoreBp} desc))[1]`,
    })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .where(and(eq(t.screeningRun.investorFileId, fileId), eq(t.screeningHit.decision, 'pending')))
  const at = new Date(last.at).toISOString()
  const hits = pending?.n ?? 0
  // Compliance reads the count and reviews the first match (BO-43); the other roles, only that a
  // review is under way, with no count and no name.
  return hits > 0
    ? {
        state: 'review',
        at,
        hits: compliance ? hits : null,
        first: compliance ? (pending?.first ?? null) : null,
      }
    : { state: 'clear', at }
}

async function householdOf(db: Database, householdId: string) {
  const [h] = await db
    .select({
      id: t.household.id,
      name: t.household.name,
      firm: t.organisation.legalName,
      adviser: t.appUser.displayName,
    })
    .from(t.household)
    .leftJoin(t.organisation, eq(t.organisation.id, t.household.adviserFirmId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.household.referentAdviserId))
    .where(eq(t.household.id, householdId))
  if (!h) return null
  const holders = await db
    .select({
      id: t.holder.id,
      type: t.holder.type,
      personId: t.holder.personId,
      first: t.person.firstNames,
      last: t.person.lastName,
      legal: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.householdId, householdId), isNotNull(t.holder.id)))
  // A person who left the household is no longer one of its members (as the clients' list reads).
  const current = new Set(
    (
      await db
        .select({ personId: t.householdMember.personId })
        .from(t.householdMember)
        .where(
          and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)),
        )
    ).map((m) => m.personId),
  )
  return {
    ...h,
    members: holders
      .filter((r) => r.type === 'person' && r.personId !== null && current.has(r.personId))
      .map((r) => ({ holderId: r.id, name: `${r.first ?? ''} ${r.last ?? ''}`.trim() })),
    companies: holders.filter((r) => r.type === 'legal_entity').map((r) => r.legal ?? ''),
  }
}

/**
 * The delegate of a signature by delegation: the one signatory whose power compliance accepted
 * and still in force, among those the rule names when it names some (less those the team took
 * off the file, 13 c), as the team's rule card reads them. None, or more than one: no one named
 * (« Délégataire pas encore accepté »).
 */
async function delegateOf(
  db: Database,
  holderId: string,
  organisationId: string,
  named: string[] | null,
  now: Date,
) {
  const today = now.toISOString().slice(0, 10)
  const gone = new Set((await ruleRemoved(db, holderId)).map((p) => p.personId))
  const rows = await db
    .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
    .from(t.relationship)
    .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .where(
      and(
        eq(t.relationship.toOrganisationId, organisationId),
        eq(t.relationship.type, 'authorised_signatory'),
        eq(t.relationship.status, 'validated'),
        isNotNull(t.relationship.validatedBy),
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${today}`),
      ),
    )
  const people = [...new Map(rows.map((r) => [r.id, r])).values()].filter(
    (r) => !gone.has(r.id) && (!named || named.includes(r.id)),
  )
  const [one] = people
  return people.length === 1 && one ? `${one.first ?? ''} ${one.last ?? ''}`.trim() : null
}

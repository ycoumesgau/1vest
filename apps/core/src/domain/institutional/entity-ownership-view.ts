import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  decisionsFromLines,
  type EntityFlags,
  flagsFromLines,
  notRetainedOf,
  statusLines,
  statusStops,
} from '../ownership/entity-status'
import {
  type GraphLink,
  type GraphNode,
  loadGraph,
  nodesOf,
  readingPages,
} from '../ownership/graph'
import {
  type Basis,
  CAPITAL_TYPES,
  candidatesOf,
  type LinkType,
  type RuleLink,
  SHARE_TYPES,
} from '../ownership/rules'
import type { Tx } from '../write'
import { entityPersons, linksOwed } from './entity-persons'
import { TEAM_OPEN } from './entity-update'
import { SECTION_SENT } from './identity-pending'

/**
 * INV-63 « Détention et contrôle » as the entity's team reads it (D1 v269 `Detention`, (suite) v30
 * and v50; #721 granted 13/12): the graph of its links with where each comes from (`register`,
 * `read`, `added`, or `onevest` for a link 1vest holds already), what the team declared and what
 * compliance decided, the candidates the rules give from the declared links, the branches with
 * nobody above them, and what still holds the section. Kept apart from the page's read and its
 * gestures (`entity-ownership.ts`) so that INV-61's file reads `ownershipPending` without importing
 * them.
 *
 * - A link the team validates or adds is `declared`: it counts for the team's candidates at once,
 *   never for compliance's (BO-42), which only its acceptance makes `validated`.
 * - A link refused (`to_correct`) leaves the calculation until it is declared again.
 * - A proposal discarded or a link removed (`removed_at`) leaves the graph, kept and restorable.
 * - The officers the register names are links of their own (« Repris du registre »): no
 *   declaration, no decision.
 */

/** The team's lines on its file's links (`file.link_*`), each with its timeline and outbox rows. */
// One constant per code, so the audit log's scan reads each line the team writes.
export const LINK_DECLARED = 'file.link_declared'
export const LINK_PROPOSAL_CORRECTED = 'file.link_proposal_corrected'
export const LINK_DISCARDED = 'file.link_discarded'
export const LINK_RESTORED = 'file.link_restored'
export const LINK_CLIENT_ADDED = 'file.link_client_added'
export const LINK_CLIENT_EDITED = 'file.link_client_edited'
export const LINK_CLIENT_REMOVED = 'file.link_client_removed'
/** Read by BO-42 (`files/ownership.ts`, `LINK_CLIENT_CORRECTED`) as « Avant la correction ». */
export const LINK_TEAM_CORRECTED = 'file.link_client_corrected'
export const OWNERSHIP_LINES = {
  declared: LINK_DECLARED,
  proposalCorrected: LINK_PROPOSAL_CORRECTED,
  discarded: LINK_DISCARDED,
  restored: LINK_RESTORED,
  added: LINK_CLIENT_ADDED,
  edited: LINK_CLIENT_EDITED,
  removed: LINK_CLIENT_REMOVED,
  corrected: LINK_TEAM_CORRECTED,
} as const
const TEAM_ACTIONS: string[] = Object.values(OWNERSHIP_LINES)

/** How a control by other means is held (v30 point 10's four cards). */
export const CONTROL_MEANS = ['appoints_officers', 'veto', 'agreement', 'other'] as const
export type ControlMeans = (typeof CONTROL_MEANS)[number]

/** The regulated statuses that stop a branch (`files/category.ts`). */
const REGULATED = ['insurer', 'credit_institution', 'aif']

export type LinkOrigin = 'register' | 'read' | 'added' | 'onevest'
/** The link as the team reads it: to validate, declared, validated by 1vest, to correct. */
export type LinkState = 'proposed' | 'declared' | 'validated' | 'to_correct' | 'register'

export type { EntityFlags }

export type TeamLink = {
  id: string
  fromPersonId: string | null
  fromOrganisationId: string | null
  toOrganisationId: string
  type: LinkType
  percentBp: number | null
  origin: LinkOrigin
  state: LinkState
  startsOn: string | null
  sourceDocumentId: string | null
  sourcePage: number | null
  proposedBy: GraphLink['proposedBy']
  declaredBy: string | null
  declaredAt: Date | null
  modifiedAt: Date | null
  validatedAt: Date | null
  refusedBy: string | null
  refusedAt: Date | null
  refusedReason: string | null
  createdAt: Date
  /** The register's office of an officer (`president`, `chief_executive`). */
  office: string | null
  /** A legal representative's function, as the team typed it (« Directrice générale déléguée »). */
  function: string | null
  /** A control by other means: how, and the team's « Précisions ». */
  control: { means: ControlMeans; detail: string } | null
}

export type Line = {
  seq: number
  action: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  by: string | null
  at: Date
}

export type TeamCandidate = {
  personId: string
  shareBp: number | null
  capitalBp: number
  votesBp: number
  basis: Basis | 'other_means'
  /** Each chain from the person to the entity, as link ids from the person down. */
  paths: string[][]
  linkIds: string[]
  /** « À valider »: a candidate only once its proposals are validated. */
  toValidate: boolean
}

export type Incomplete = {
  organisationId: string
  /** The share of the entity's capital that passes through it (« 80 % du capital passe par … »). */
  capitalBp: number
}

const field = (r: Record<string, unknown> | null, key: string) =>
  r && typeof r[key] === 'string' ? (r[key] as string) : null
export const lineLink = (l: Pick<Line, 'before' | 'after'>) =>
  field(l.after, 'linkId') ?? field(l.before, 'linkId')

/** The team's lines on a file, oldest first. */
export async function ownershipLines(db: Database | Tx, fileId: string): Promise<Line[]> {
  return db
    .select({
      seq: t.timelineEvent.seq,
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      by: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, TEAM_ACTIONS),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq)) as Promise<Line[]>
}

/** The officers the file's identity block names, and when the block was written. */
async function registerOf(db: Database | Tx, fileId: string) {
  const [block] = await db
    .select({ data: t.fileBlock.data, at: t.fileBlock.createdAt })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const officers = (block?.data as Record<string, unknown> | undefined)?.officers
  const list = Array.isArray(officers)
    ? officers.flatMap((o: { personId?: unknown; role?: unknown }) =>
        typeof o?.personId === 'string'
          ? [{ personId: o.personId, role: typeof o.role === 'string' ? o.role : null }]
          : [],
      )
    : []
  return { officers: list, at: block?.at ?? null }
}

const isShare = (type: string) => (SHARE_TYPES as readonly string[]).includes(type)

/** The link a rule reads: declared, validated or from the register count; a proposal is apart. */
const ruleLink = (l: TeamLink, status: RuleLink['status']): RuleLink => ({
  id: l.id,
  fromPersonId: l.fromPersonId,
  fromOrganisationId: l.fromOrganisationId,
  toOrganisationId: l.toOrganisationId,
  type: l.type,
  percentBp: l.percentBp,
  status,
})

export const counts = (l: TeamLink) =>
  l.state === 'declared' || l.state === 'validated' || l.state === 'register'

/** The share of `subject`'s capital that reaches each entity above it, through `links`. */
function capitalThrough(subject: string, links: RuleLink[]) {
  const into = new Map<string, RuleLink[]>()
  for (const l of links) {
    if (!(CAPITAL_TYPES as readonly string[]).includes(l.type) || !l.fromOrganisationId) continue
    into.set(l.toOrganisationId, [...(into.get(l.toOrganisationId) ?? []), l])
  }
  const through = new Map<string, number>([[subject, 1]])
  const climb = (org: string, fraction: number, seen: Set<string>) => {
    for (const l of into.get(org) ?? []) {
      const from = l.fromOrganisationId as string
      if (seen.has(from)) continue
      const share = fraction * ((l.percentBp ?? 0) / 10_000)
      through.set(from, (through.get(from) ?? 0) + share)
      climb(from, share, new Set([...seen, from]))
    }
  }
  climb(subject, 1, new Set([subject]))
  return through
}

export type OwnershipView = Awaited<ReturnType<typeof ownershipView>>

/**
 * The team's view of its entity's graph, for its current file. Null for a holder that is not a
 * legal entity.
 */
export async function ownershipView(
  db: Database | Tx,
  file: { id: string; holderId: string },
  now: Date,
) {
  const [holder] = await db
    .select({ type: t.holder.type, organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  if (holder?.type !== 'legal_entity' || !holder.organisationId) return null
  const subject = holder.organisationId
  const graph = await loadGraph(db, subject, now)
  const lines = await ownershipLines(db, file.id)
  const register = await registerOf(db, file.id)
  const officers = new Map(register.officers.map((o) => [o.personId, o.role]))
  // The last word of the team's lines on each link: a function, a control, an entity's flags.
  const latest = new Map<string, Record<string, unknown>>()
  const flagsOf = new Map<string, EntityFlags>()
  for (const l of lines) {
    const id = lineLink(l)
    if (id && l.after) latest.set(id, l.after)
  }
  for (const [id, f] of flagsFromLines(lines)) flagsOf.set(id, f)
  // Compliance's word on the statuses the team declared (D3 v232 4, D1 (suite) v62 2).
  const statusDecisions = decisionsFromLines(await statusLines(db, file.id))
  const links: TeamLink[] = []
  for (const l of graph.links) {
    const officer = l.fromPersonId !== null && officers.has(l.fromPersonId)
    let origin: LinkOrigin
    let state: LinkState
    if (l.type === 'legal_representative' && l.proposedBy !== 'client') {
      // An officer's link is the register's; another representative's power (« Personnes »,
      // 1vest's) is decided in BO-42 block 4 and drawn here only once 1vest holds it.
      if (officer) {
        origin = 'register'
        state = 'register'
      } else if (l.status === 'validated') {
        origin = 'onevest'
        state = 'validated'
      } else continue
    } else {
      origin =
        l.proposedBy === 'reading'
          ? 'read'
          : l.proposedBy === 'client'
            ? 'added'
            : l.proposedBy === 'staff'
              ? 'onevest'
              : l.status === 'proposed'
                ? 'read'
                : 'onevest'
      state = l.status
    }
    const said = latest.get(l.id) ?? null
    const means = field(said, 'means')
    links.push({
      id: l.id,
      fromPersonId: l.fromPersonId,
      fromOrganisationId: l.fromOrganisationId,
      toOrganisationId: l.toOrganisationId,
      type: l.type,
      percentBp: l.percentBp,
      origin,
      state,
      startsOn: null,
      sourceDocumentId: l.sourceDocumentId,
      sourcePage: l.sourcePage,
      proposedBy: l.proposedBy,
      declaredBy: l.declaredBy,
      declaredAt: l.declaredAt,
      modifiedAt: l.modifiedAt,
      validatedAt: l.validatedAt,
      refusedBy: l.refusedBy,
      refusedAt: l.refusedAt,
      refusedReason: l.refusedReason,
      createdAt: l.createdAt,
      office: officer ? (officers.get(l.fromPersonId as string) ?? null) : null,
      function: l.type === 'legal_representative' ? field(said, 'function') : null,
      control:
        l.type === 'controls' && means && (CONTROL_MEANS as readonly string[]).includes(means)
          ? { means: means as ControlMeans, detail: field(said, 'detail') ?? '' }
          : null,
    })
  }
  // « Depuis le »: the graph's read leaves the dates out; one query for the links shown.
  if (links.length > 0) {
    const dates = await db
      .select({ id: t.relationship.id, startsOn: t.relationship.startsOn })
      .from(t.relationship)
      .where(
        inArray(
          t.relationship.id,
          links.map((l) => l.id),
        ),
      )
    const on = new Map(dates.map((d) => [d.id, d.startsOn]))
    for (const l of links) l.startsOn = on.get(l.id) ?? null
  }
  // An officer with no link of the register's own yet is one, drawn from the identity block.
  for (const [personId, role] of officers) {
    if (
      links.some(
        (l) =>
          l.fromPersonId === personId &&
          l.type === 'legal_representative' &&
          l.toOrganisationId === subject,
      )
    ) {
      continue
    }
    links.push({
      id: `register-${personId}`,
      fromPersonId: personId,
      fromOrganisationId: null,
      toOrganisationId: subject,
      type: 'legal_representative',
      percentBp: null,
      origin: 'register',
      state: 'register',
      startsOn: null,
      sourceDocumentId: null,
      sourcePage: null,
      proposedBy: null,
      declaredBy: null,
      declaredAt: null,
      modifiedAt: null,
      validatedAt: null,
      refusedBy: null,
      refusedAt: null,
      refusedReason: null,
      createdAt: register.at ?? now,
      office: role,
      function: null,
      control: null,
    })
  }
  const nodes: GraphNode[] = await nodesOf(db, subject, links)
  // The rules on what the team declared; then with its proposals, for « À valider ».
  const declared = links.filter(counts).map((l) => ruleLink(l, 'validated'))
  const proposals = links.filter((l) => l.state === 'proposed')
  const controllers = [
    ...new Set(
      links
        .filter((l) => l.type === 'controls' && counts(l) && l.fromPersonId)
        .map((l) => l.fromPersonId as string),
    ),
  ]
  const actual = candidatesOf(subject, declared, { otherMeans: controllers.length > 0 }).candidates
  const assumed = candidatesOf(subject, [
    ...declared,
    ...proposals.map((l) => ruleLink(l, 'validated')),
  ]).candidates.filter((c) => c.basis !== 'legal_representative')
  const candidates: TeamCandidate[] = [
    ...actual.map((c) => ({ ...c, toValidate: false })),
    ...assumed
      .filter((c) => !actual.some((a) => a.personId === c.personId))
      .map((c) => ({ ...c, toValidate: true })),
  ]
  // A person who controls the entity by other means is a candidate whatever her share (v30 10).
  for (const personId of controllers) {
    if (candidates.some((c) => c.personId === personId)) continue
    candidates.push({
      personId,
      shareBp: null,
      capitalBp: 0,
      votesBp: 0,
      basis: 'other_means',
      paths: links
        .filter((l) => l.type === 'controls' && counts(l) && l.fromPersonId === personId)
        .map((l) => [l.id]),
      linkIds: links
        .filter((l) => l.type === 'controls' && counts(l) && l.fromPersonId === personId)
        .map((l) => l.id),
      toValidate: false,
    })
  }
  // A branch stops at a natural person, a listed, regulated or public entity (v30 12, rule 1).
  const organisations = nodes.filter((n) => n.kind === 'organisation').map((n) => n.id)
  const orgRows =
    organisations.length > 0
      ? await db
          .select({
            id: t.organisation.id,
            regulated: t.organisation.regulatedStatus,
            declared: t.organisation.declaredRegulatedStatus,
          })
          .from(t.organisation)
          .where(inArray(t.organisation.id, organisations))
      : []
  const stops = (id: string) => {
    const row = orgRows.find((o) => o.id === id)
    const flags = flagsOf.get(id)
    return (
      (!!row?.regulated && REGULATED.includes(row.regulated)) ||
      !!row?.declared ||
      statusStops(flags, statusDecisions.get(id))
    )
  }
  const reckoned = [...declared, ...proposals.map((l) => ruleLink(l, 'validated'))]
  const through = capitalThrough(subject, reckoned)
  const incomplete: Incomplete[] = organisations
    .filter(
      (id) =>
        (id === subject ||
          links.some((l) => l.fromOrganisationId === id && l.state !== 'to_correct')) &&
        !reckoned.some((l) => l.toOrganisationId === id && isShare(l.type)) &&
        !stops(id),
    )
    .map((id) => ({ organisationId: id, capitalBp: Math.round((through.get(id) ?? 0) * 10_000) }))
  return {
    subject,
    nodes,
    links,
    lines,
    candidates,
    incomplete,
    flags: flagsOf,
    statusDecisions,
    registeredAt: register.at,
  }
}

/**
 * The incomplete branches the team owes because 1vest did not retain a status it declared (D1
 * (suite) v62 20 c, 20 e): the entity itself while no one is above it, then any entity added
 * above it with no one above in turn, until a person or a retained status. The team adds who
 * holds them in review too.
 */
type BranchView = Pick<
  NonNullable<Awaited<ReturnType<typeof ownershipView>>>,
  'incomplete' | 'flags' | 'statusDecisions' | 'links'
>

export function refusedBranches(view: BranchView): string[] {
  return [...new Set([...refusedBranchesBy(view).values()].flat())]
}

/**
 * The same branches, by the entity whose status was not retained: the back office counts one
 * « chez le client » while any of its own is open (D3 v232 4 ter), as the team owes it.
 */
export function refusedBranchesBy(view: BranchView): Map<string, string[]> {
  const open = new Set(view.incomplete.map((i) => i.organisationId))
  const by = new Map<string, string[]>()
  for (const id of view.flags.keys()) {
    if (!notRetainedOf(view.flags.get(id), view.statusDecisions.get(id))) continue
    const above = new Set([id])
    for (let grew = true; grew; ) {
      grew = false
      for (const l of view.links) {
        const from = l.fromOrganisationId
        if (from && l.toOrganisationId && above.has(l.toOrganisationId) && !above.has(from)) {
          above.add(from)
          grew = true
        }
      }
    }
    by.set(
      id,
      view.incomplete.map((i) => i.organisationId).filter((o) => above.has(o) && open.has(o)),
    )
  }
  return by
}

/** The removed and discarded links of the entity's graph, kept for « Liens écartés » and « retirés ». */
export async function setAsideLinks(db: Database | Tx, subject: string, organisations: string[]) {
  const into = [...new Set([subject, ...organisations])]
  return db
    .select()
    .from(t.relationship)
    .where(
      and(
        inArray(t.relationship.toOrganisationId, into),
        sql`${t.relationship.removedAt} IS NOT NULL`,
        inArray(t.relationship.proposedBy, ['reading', 'client']),
      ),
    )
    .orderBy(desc(t.relationship.removedAt))
}

/** The pages a reading found its proposals on, for the team's links. */
export const pagesOf = (db: Database | Tx, view: Pick<OwnershipView & object, 'links'>) =>
  readingPages(
    db,
    view.links.filter((l) => l.origin === 'read').map((l) => l.id),
  )

/**
 * What holds the ownership section (INV-61's send and the file's submission): a proposal to
 * validate, a link to correct, a branch with nobody above it, a beneficial owner « Personnes »
 * declared with no link (`linksOwed`); and whether the team changed a link since the section was
 * last sent (`unsent`, « la revue reprend alors »). A link to correct holds it whatever the
 * file's status (compliance refuses in review); the rest only while the file is the team's.
 */
export async function ownershipPending(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  now: Date,
): Promise<{ owed: boolean; unsent: boolean }> {
  const none = { owed: false, unsent: false }
  const [order] = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(eq(t.subscription.holderId, file.holderId), eq(t.subscription.channel, 'institutional')),
    )
    .limit(1)
  const open = TEAM_OPEN.includes(file.status)
  // A retail entity's file has no INV-63: only the people « Personnes » owes (as before).
  if (!order) {
    return { owed: open && (await linksOwed(db, file.holderId, now)).length > 0, unsent: false }
  }
  const view = await ownershipView(db, file, now)
  if (!view) return none
  const toCorrect = view.links.some((l) => l.state === 'to_correct')
  // A status 1vest did not retain leaves its branch incomplete: the team owes who holds the
  // entity, in review too, as a refused link (D1 (suite) v62 20 c).
  const owed =
    toCorrect ||
    refusedBranches(view).length > 0 ||
    (open &&
      (view.links.some((l) => l.state === 'proposed') ||
        view.incomplete.length > 0 ||
        (await linksOwed(db, file.holderId, now)).length > 0))
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'ownership'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const last = view.lines.at(-1)
  const unsent = !!last && (!sent || last.seq > sent.seq)
  return { owed, unsent }
}

/** Whether a person is one of the entity's people (« Personnes ») or of its graph, by name. */
export async function knownPeople(
  db: Database | Tx,
  holderId: string,
  view: OwnershipView & object,
  now: Date,
) {
  const ids = new Set(view.nodes.filter((n) => n.kind === 'person').map((n) => n.id))
  for (const p of (await entityPersons(db, holderId, now)).persons) ids.add(p.personId)
  if (ids.size === 0) return []
  return db
    .select({ id: t.person.id, firstNames: t.person.firstNames, lastName: t.person.lastName })
    .from(t.person)
    .where(inArray(t.person.id, [...ids]))
}

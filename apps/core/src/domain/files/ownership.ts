import { and, asc, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { ownershipView, refusedBranchesBy } from '../institutional/entity-ownership-view'
import {
  closeIfLast,
  type LinkOutcome,
  piecesFor,
  REGISTRY_CORRECTED,
  REGISTRY_RETAINED,
  type RegistryReport,
  registryReportsOf,
  reportIdOf,
  type ToldLink,
} from '../institutional/registry-reports'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import {
  decisionsFromLines,
  ENTITY_STATUS_CANCELLED,
  ENTITY_STATUS_CONFIRMED,
  ENTITY_STATUS_NOT_RETAINED,
  type EntityStatus,
  flagsFromLines,
  statusesOf,
  statusLines,
  undecidedOf,
} from '../ownership/entity-status'
import { type GraphLink, type GraphNode, loadGraph, readingPages } from '../ownership/graph'
import { decisionsOf, ownersOf } from '../ownership/owners'
import {
  candidatesOf,
  closesCycle,
  GRAPH_TYPES,
  LINK_TYPES,
  type LinkType,
  SHARE_TYPES,
} from '../ownership/rules'
import { REASON_MAX } from '../work/tasks'
import { record, type Tx, type Writer } from '../write'
import { isDay, parisDay } from './fields'
import { isUuid } from './screening'
import { decidableFor, sectionsSentOf } from './section-decidable'

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (D3 v174 `BO-42-entite`;
 * #889, granted on comment 7488560887). Compliance reads the entity's graph, validates, corrects or
 * sets aside what the preparer declared or a reading proposed, adds or removes a link of its own,
 * and decides each beneficial owner the rules compute from the validated links. Served to
 * compliance only (the guard of `screening.decide`, as `file.registers`); decided while the file
 * is in review. Every gesture is a staff-only line of the file's history; a decision on an owner
 * is a row of its own (`beneficial_owner_decision`), never a `beneficial_owner` link.
 */

/**
 * Compliance decides blocks 1 and 2 on a file in review, or on a draft once « Détention et
 * contrôle » is sent (`decidableFor`, #1228). A file returned to the team for an item
 * (`info_requested`) is read only until it comes back (D3 v210 state 14, « Retourné »).
 */

type FileLike = { id: string; holderId: string; status: string }

async function subjectOf(db: Database | Tx, holderId: string) {
  const [row] = await db
    .select({ type: t.holder.type, organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return row?.type === 'legal_entity' && row.organisationId ? row.organisationId : null
}

async function namesOf(db: Database | Tx, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))]
  if (wanted.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

const who = (names: Map<string, string>, id: string | null) =>
  id ? { id, name: names.get(id) ?? null } : null

/** A line of blocks 1 and 2 in the file's history: what a link was before and after a gesture. */
type LinkLine = {
  action: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  by: string | null
  at: Date
}

/** The file's gestures on its graph's links, oldest first (`file.link_*`). */
async function linkLines(db: Database | Tx, fileId: string): Promise<LinkLine[]> {
  const rows = await db
    .select({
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
        like(t.timelineEvent.action, 'file.link_%'),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  return rows
}

const field = (r: Record<string, unknown> | null, key: string) =>
  r && typeof r[key] === 'string' ? (r[key] as string) : null
const lineLink = (l: LinkLine) => field(l.after, 'linkId') ?? field(l.before, 'linkId')
/** A link as a line told it: who held what, as what, how much. */
const told = (r: Record<string, unknown> | null) => ({
  from: field(r, 'from'),
  to: field(r, 'to'),
  type: field(r, 'type'),
  percentBp: r && typeof r.percentBp === 'number' ? r.percentBp : null,
})

/** When each link was last corrected: a decision on a chain corrected since re-opens. */
const correctedAt = (lines: LinkLine[]) => {
  const at = new Map<string, Date>()
  for (const l of lines) {
    const id = lineLink(l)
    if (l.action === 'file.link_corrected' && id) at.set(id, l.at)
  }
  return at
}

/** The names of people and entities a line names, in the graph or no longer. */
export async function partyNames(db: Database | Tx, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => isUuid(id)))]
  const names = new Map<string, string>()
  if (wanted.length === 0) return names
  const people = await db
    .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
    .from(t.person)
    .where(inArray(t.person.id, wanted))
  for (const p of people) names.set(p.id, `${p.first} ${p.last}`.trim())
  const orgs = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(inArray(t.organisation.id, wanted))
  for (const o of orgs) names.set(o.id, o.name)
  return names
}

/**
 * The team's line of a link it corrected after compliance's refusal (INV-63, written by the
 * team's gesture): `before` holds the version refused, with its declaration date
 * (`declaredAt`), `after` the version declared again.
 */
export const LINK_CLIENT_CORRECTED = 'file.link_client_corrected'

const beforeCorrection = (l: LinkLine) => ({
  type: told(l.before).type,
  percentBp: told(l.before).percentBp,
  declaredAt: field(l.before, 'declaredAt'),
})

/**
 * Each declarer's role in the entity's team (« préparateur de l'équipe »): their latest grant on
 * the holder or on its group (a team is the group's, D1 v252 `Equipe`).
 */
export async function teamRoles(db: Database | Tx, holderId: string, userIds: string[]) {
  const roles = new Map<string, string>()
  const wanted = [...new Set(userIds)]
  if (wanted.length === 0) return roles
  const [holder] = await db
    .select({ groupId: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const grants = await db
    .select({ userId: t.accessGrant.userId, role: t.accessGrant.role })
    .from(t.accessGrant)
    .where(
      and(
        inArray(t.accessGrant.userId, wanted),
        holder?.groupId
          ? or(
              eq(t.accessGrant.holderId, holderId),
              eq(t.accessGrant.clientGroupId, holder.groupId),
            )
          : eq(t.accessGrant.holderId, holderId),
      ),
    )
    .orderBy(desc(t.accessGrant.startsAt))
  for (const g of grants) if (!roles.has(g.userId)) roles.set(g.userId, g.role)
  return roles
}

/**
 * Blocks 1 and 2 of an entity's file, as compliance reads them: the graph's nodes and links (the
 * proposals with where they were read), the beneficial owners with their decisions, the people not
 * yet candidates, and what is left to do. Null for a person's file.
 */
export async function ownershipOf(db: Database | Tx, file: FileLike, now: Date) {
  const subject = await subjectOf(db, file.holderId)
  if (!subject) return null
  const graph = await loadGraph(db, subject, now)
  const lines = await linkLines(db, file.id)
  const { owners, pending } = ownersOf(
    subject,
    graph.links,
    await decisionsOf(db, subject, now),
    correctedAt(lines),
  )
  const documentIds = [
    ...new Set(graph.links.flatMap((l) => (l.sourceDocumentId ? [l.sourceDocumentId] : []))),
  ]
  // A source is named only when it is one of the holder's own documents.
  const documents =
    documentIds.length > 0
      ? await db
          .select({ id: t.document.id, title: t.document.title })
          .from(t.document)
          .where(and(inArray(t.document.id, documentIds), eq(t.document.holderId, file.holderId)))
      : []
  const titles = new Map(documents.map((d) => [d.id, d.title]))
  const pages = await readingPages(
    db,
    graph.links.filter((l) => l.proposedBy === 'reading').map((l) => l.id),
  )
  // D3 v210: a proposal corrected keeps what it proposed; one set aside is read in « Écartées ».
  const corrections = new Map<string, LinkLine>()
  for (const l of lines) {
    const id = lineLink(l)
    if (l.action === 'file.link_corrected' && field(l.before, 'status') === 'proposed' && id) {
      if (!corrections.has(id)) corrections.set(id, l)
    }
  }
  const setAside = lines.filter((l) => l.action === 'file.link_set_aside')
  // The team's discards (INV-63, D3 v232 1): the last line of each link the team set aside, and
  // the links validated anyway since.
  const teamDiscards = new Map<string, LinkLine>()
  const teamRestores = new Map<string, LinkLine>()
  const anyway = new Map<string, LinkLine>()
  for (const l of lines) {
    const id = lineLink(l)
    if (!id) continue
    if (l.action === LINK_TEAM_DISCARDED) {
      teamDiscards.set(id, l)
      teamRestores.delete(id)
    }
    if (l.action === 'file.link_restored' && teamDiscards.has(id)) teamRestores.set(id, l)
    if (l.action === LINK_VALIDATED_ANYWAY) anyway.set(id, l)
    // A later decision on the link is its own (a correction, a removal then a new validation).
    else if (
      [
        'file.link_validated',
        'file.link_corrected',
        'file.link_removed',
        'file.link_accepted',
      ].includes(l.action)
    )
      anyway.delete(id)
  }
  const organisations = graph.nodes.filter((n) => n.kind === 'organisation').map((n) => n.id)
  const discardedRows =
    teamDiscards.size > 0
      ? await db
          .select()
          .from(t.relationship)
          .where(
            and(
              inArray(t.relationship.id, [...teamDiscards.keys()]),
              inArray(t.relationship.toOrganisationId, [...new Set([subject, ...organisations])]),
              sql`${t.relationship.removedAt} IS NOT NULL`,
              eq(t.relationship.proposedBy, 'reading'),
              eq(t.relationship.status, 'proposed'),
            ),
          )
      : []
  const discardedPages = await readingPages(
    db,
    discardedRows.map((r) => r.id),
  )
  const discardedTitles = discardedRows.some((r) => r.sourceDocumentId)
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(
          and(
            inArray(
              t.document.id,
              discardedRows.flatMap((r) => (r.sourceDocumentId ? [r.sourceDocumentId] : [])),
            ),
            eq(t.document.holderId, file.holderId),
          ),
        )
    : []
  // « Ajouté par vous le … » (D3 v210 state 2): a link compliance added, not proposed.
  const added = new Map<string, LinkLine>()
  for (const l of lines) {
    const id = lineLink(l)
    if (l.action === 'file.link_added' && id) added.set(id, l)
  }
  // What changed under a decision the graph re-opened, after it was taken (« À revoir »).
  const CHANGES: Record<string, 'added' | 'corrected' | 'removed'> = {
    'file.link_added': 'added',
    'file.link_validated': 'added',
    'file.link_accepted': 'added',
    'file.link_corrected': 'corrected',
    'file.link_removed': 'removed',
    // The entity team's own gestures on its graph (INV-63).
    'file.link_declared': 'added',
    'file.link_client_added': 'added',
    'file.link_restored': 'added',
    'file.link_proposal_corrected': 'corrected',
    'file.link_client_edited': 'corrected',
    'file.link_client_corrected': 'corrected',
    'file.link_discarded': 'removed',
    'file.link_client_removed': 'removed',
  }
  const changesOf = (o: (typeof owners)[number]) => {
    if (!o.reopened) return []
    const since = o.reopened.decidedAt?.getTime() ?? 0
    const ids = new Set([...o.reopened.linkIds, ...o.linkIds])
    return lines.flatMap((l) => {
      const id = lineLink(l)
      const kind = CHANGES[l.action]
      if (!kind || !id || !ids.has(id) || l.at.getTime() <= since) return []
      return [
        {
          kind,
          linkId: id,
          at: l.at.toISOString(),
          link: named(told(kind === 'removed' ? l.before : l.after)),
          was: kind === 'corrected' ? told(l.before) : null,
        },
      ]
    })
  }
  const sLines = await statusLines(db, file.id)
  const names = await namesOf(db, [
    ...sLines.map((l) => l.by),
    ...graph.links.flatMap((l) => [l.validatedBy, l.declaredBy, l.refusedBy]),
    ...owners.flatMap((o) => [
      o.decidedBy,
      o.reopened?.decidedBy ?? null,
      o.cancelled?.decidedBy ?? null,
      o.cancelled?.cancelledBy ?? null,
    ]),
    ...lines.map((l) => l.by),
  ])
  const parties = await partyNames(
    db,
    lines.flatMap((l) => [
      field(l.before, 'from'),
      field(l.after, 'from'),
      field(l.before, 'to'),
      field(l.after, 'to'),
    ]),
  )
  // A link a line tells, with the names of its two ends: a node may have left the graph since.
  const named = (link: ReturnType<typeof told>) => ({
    ...link,
    fromName: link.from ? (parties.get(link.from) ?? null) : null,
    toName: link.to ? (parties.get(link.to) ?? null) : null,
  })
  const personName = new Map(graph.nodes.map((n) => [n.id, n.name]))
  const nodes: GraphNode[] = [...graph.nodes]
  // People decided by other means may stand outside the graph: they enter it, with no link.
  const outside = owners.filter((o) => !personName.has(o.personId)).map((o) => o.personId)
  if (outside.length > 0) {
    const rows = await db
      .select({
        id: t.person.id,
        first: t.person.firstNames,
        last: t.person.lastName,
        civility: t.person.civility,
      })
      .from(t.person)
      .where(inArray(t.person.id, outside))
    for (const r of rows) {
      const name = `${r.first} ${r.last}`.trim()
      personName.set(r.id, name)
      nodes.push({
        id: r.id,
        kind: 'person',
        name,
        firstNames: r.first,
        lastName: r.last,
        civility: r.civility,
      })
    }
  }
  // A validated link under a decision: removing it re-opens the decision, at the share it leaves
  // (D3 v210, the warning of « Retirer »).
  const reopensOf = (l: GraphLink) => {
    const held = owners.filter(
      (o) => (o.decision === 'confirmed' || o.decision === 'set_aside') && o.linkIds.includes(l.id),
    )
    if (held.length === 0) return []
    const without = candidatesOf(
      subject,
      graph.links.filter((x) => x.id !== l.id),
    ).candidates
    return held.map((o) => ({
      personId: o.personId,
      name: personName.get(o.personId) ?? null,
      decision: o.decision,
      shareBp: o.shareBp,
      nextShareBp: without.find((c) => c.personId === o.personId)?.shareBp ?? null,
    }))
  }
  const representatives = new Set(
    graph.links
      .filter(
        (l) =>
          l.type === 'legal_representative' &&
          l.status === 'validated' &&
          l.toOrganisationId === subject,
      )
      .flatMap((l) => (l.fromPersonId ? [l.fromPersonId] : [])),
  )
  const decidable = await decidableFor(db, file, 'ownership')
  // Block 1's proposals: an officer's powers wait in block 4, not here.
  const proposals = graph.links.filter(
    (l) => l.status === 'proposed' && (GRAPH_TYPES as readonly string[]).includes(l.type),
  )
  // INV-63's declarations (D3 v224): to decide here, or back with the team to correct.
  // The graph's links the team declared; a declared representative waits for part B (D3 to draw).
  const teams = graph.links.filter((l) => l.type !== 'legal_representative')
  const declared = teams.filter((l) => l.status === 'declared')
  const withClient = teams.filter((l) => l.status === 'to_correct')
  const roles = await teamRoles(db, file.holderId, [
    ...graph.links.flatMap((l) => (l.declaredBy ? [l.declaredBy] : [])),
    ...[...teamDiscards.values()].flatMap((l) => (l.by ? [l.by] : [])),
  ])
  const declarer = (id: string | null) => {
    const named = who(names, id)
    return named ? { ...named, role: roles.get(named.id) ?? null } : null
  }
  // « Avant la correction » (D3 v224 state 4): the version the team corrected after a refusal.
  // Read by link, on whichever file the team corrected it: an upper link may sit in the graphs of
  // two entities of a group, each team correcting it in its own file.
  const clientCorrections = new Map<string, LinkLine>()
  const ids = graph.links.map((l) => l.id)
  const corrected =
    ids.length > 0
      ? await db
          .select({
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
              eq(t.timelineEvent.action, LINK_CLIENT_CORRECTED),
              inArray(sql<string>`${t.timelineEvent.after}->>'linkId'`, ids),
            ),
          )
          .orderBy(asc(t.timelineEvent.seq))
      : []
  for (const l of corrected) {
    const id = lineLink(l)
    if (id) clientCorrections.set(id, l)
  }
  // The statuses the team declared on an entity it added (D3 v232 4): each decided apart from the
  // link, on the entity's node; a status not retained leaves its branch with the team.
  const flags = flagsFromLines(lines)
  const statusDecisions = decisionsFromLines(sLines)
  // The branches a status not retained leaves with the team, read as the team reads them: the
  // entity and any entity added above it with no one above in turn (D1 (suite) v62 20 c, 20 e).
  const anyNotRetained = [...statusDecisions.values()].some((m) =>
    [...m.values()].some((d) => d.kind === 'not_retained'),
  )
  const teamView = anyNotRetained ? await ownershipView(db, file, now) : null
  const branchesBy = teamView ? refusedBranchesBy(teamView) : new Map<string, string[]>()
  const statusDocs = [...statusDecisions.values()].flatMap((m) =>
    [...m.values()].flatMap((d) =>
      d.kind === 'confirmed' && d.source?.kind === 'document' ? [d.source.documentId] : [],
    ),
  )
  const statusTitles = new Map(
    (statusDocs.length > 0
      ? await db
          .select({ id: t.document.id, title: t.document.title })
          .from(t.document)
          .where(and(inArray(t.document.id, statusDocs), eq(t.document.holderId, file.holderId)))
      : []
    ).map((d) => [d.id, d.title]),
  )
  const entityStatuses = graph.nodes
    .filter((n) => n.kind === 'organisation' && statusesOf(flags.get(n.id)).length > 0)
    .map((n) => {
      const decided = statusDecisions.get(n.id)
      const declaredBy = lines.find(
        (l) => l.after?.created === 'organisation' && field(l.after, 'from') === n.id,
      )
      return {
        organisationId: n.id,
        declared: declaredBy
          ? { by: declarer(declaredBy.by), at: declaredBy.at.toISOString() }
          : null,
        statuses: statusesOf(flags.get(n.id)).map((status: EntityStatus) => {
          const d = decided?.get(status)
          return {
            status,
            decision: !d
              ? null
              : d.kind === 'confirmed'
                ? {
                    kind: d.kind,
                    by: who(names, d.by),
                    at: d.at.toISOString(),
                    reason: null,
                    source:
                      d.source?.kind === 'document'
                        ? {
                            kind: 'document' as const,
                            documentId: d.source.documentId,
                            title: statusTitles.get(d.source.documentId) ?? null,
                          }
                        : d.source,
                  }
                : {
                    kind: d.kind,
                    by: who(names, d.by),
                    at: d.at.toISOString(),
                    reason: d.reason,
                    source: null,
                  },
          }
        }),
        undecided: undecidedOf(flags.get(n.id), decided).length > 0,
        // « Branche incomplète » (D3 v232 4 ter): not retained, and no one above it yet.
        incomplete: (branchesBy.get(n.id)?.length ?? 0) > 0,
      }
    })
  // The last line of the team's that tells a control's means (`after.means`, `after.detail`).
  const controlOf = (id: string) => {
    const l = [...lines].reverse().find((x) => lineLink(x) === id && field(x.after, 'means'))
    return l
      ? { means: field(l.after, 'means') as string, detail: field(l.after, 'detail') ?? '' }
      : null
  }
  const statusesToDecide = entityStatuses.filter((e) => e.undecided).length
  const statusesWithClient = entityStatuses.filter((e) => e.incomplete).length
  const undecided = owners.filter((o) => o.decision === 'candidate')
  // The team's reports on read links (D3 v232 2): block 1's, not block 3's; open ones counted in
  // « n à décider ». Each names its link; its piece, its request and its closing as block 3's.
  const linkReports = (await registryReportsOf(db, file.id)).filter((r) => r.link)
  // A report counts while its link is drawn: one that left with a link above it in its chain comes
  // back with it, and holds no approval meanwhile (« Retirer » on the link itself is refused).
  const drawnIds = new Set(graph.links.map((l) => l.id))
  const reportsOpen = linkReports.filter(
    (r) => r.state === 'open' && drawnIds.has(r.link?.id as string),
  ).length
  return {
    // Decided in review, or on a draft whose « Détention et contrôle » is sent (#1228).
    decidable,
    // A draft's sections sent, for its banner (D3 v236, #1238); null out of draft.
    draftSections: await sectionsSentOf(db, file),
    subject,
    nodes,
    links: graph.links.map((l) => ({
      id: l.id,
      from: (l.fromPersonId ?? l.fromOrganisationId) as string,
      to: l.toOrganisationId,
      type: l.type,
      percentBp: l.percentBp,
      status: l.status,
      proposedBy: l.proposedBy,
      // A control by other means the team declared (D3 v232 3): its means and « Précisions ».
      control: l.type === 'controls' ? controlOf(l.id) : null,
      source:
        l.sourceDocumentId && titles.has(l.sourceDocumentId)
          ? {
              documentId: l.sourceDocumentId,
              title: titles.get(l.sourceDocumentId) as string,
              page: pages.get(l.id) ?? l.sourcePage,
            }
          : null,
      validatedBy: who(names, l.validatedBy),
      validatedAt: l.validatedAt?.toISOString() ?? null,
      // « Proposé à 40 %, corrigé par vous » (D3 v210 state 3).
      corrected: corrections.has(l.id)
        ? {
            type: told(corrections.get(l.id)?.before ?? null).type,
            percentBp: told(corrections.get(l.id)?.before ?? null).percentBp,
            by: who(names, corrections.get(l.id)?.by ?? null),
            at: corrections.get(l.id)?.at.toISOString() ?? null,
          }
        : null,
      reopens: l.status === 'validated' ? reopensOf(l) : [],
      added: added.has(l.id)
        ? {
            by: who(names, added.get(l.id)?.by ?? null),
            at: added.get(l.id)?.at.toISOString() ?? null,
          }
        : null,
      // INV-63: the team's declaration, compliance's refusal, the version before a correction.
      declared: l.declaredAt
        ? {
            by: declarer(l.declaredBy),
            at: l.declaredAt.toISOString(),
            modifiedAt: l.modifiedAt?.toISOString() ?? null,
          }
        : null,
      refused: l.refusedAt
        ? { by: who(names, l.refusedBy), at: l.refusedAt.toISOString(), reason: l.refusedReason }
        : null,
      // « Écartée par … le …, rétablie par lui le … » (D3 v232 1 ter): the team's discard undone.
      restoredByClient:
        l.status === 'proposed' && teamRestores.has(l.id)
          ? {
              discardedBy: declarer(teamDiscards.get(l.id)?.by ?? null),
              discardedAt: teamDiscards.get(l.id)?.at.toISOString() ?? null,
              by: who(names, teamRestores.get(l.id)?.by ?? null),
              at: teamRestores.get(l.id)?.at.toISOString() ?? null,
            }
          : null,
      // « Validé malgré l'écart » (D3 v232 1 bis): the team's discard, then compliance's reason.
      validatedAnyway:
        l.status === 'validated' && anyway.has(l.id)
          ? (() => {
              const v = anyway.get(l.id) as LinkLine
              // The team's discard before it, in the history's order.
              const d = lines
                .slice(0, lines.indexOf(v))
                .reverse()
                .find((x) => x.action === LINK_TEAM_DISCARDED && lineLink(x) === l.id)
              return {
                discardedBy: declarer(d?.by ?? null),
                discardedAt: d?.at.toISOString() ?? null,
                discardReason: d?.reason ?? null,
                by: who(names, v.by),
                at: v.at.toISOString(),
                reason: v.reason,
              }
            })()
          : null,
      correctedByClient:
        l.status !== 'to_correct' && l.refusedAt && clientCorrections.has(l.id)
          ? (() => {
              // Who corrected and when: the line's own author and time, whoever of the team it is.
              const line = clientCorrections.get(l.id) as LinkLine
              return {
                ...beforeCorrection(line),
                by: who(names, line.by),
                at: line.at.toISOString(),
              }
            })()
          : null,
    })),
    // « Écartées (n) » of the box « Propositions » (D3 v210 state 4), newest first.
    setAside: setAside
      .map((l) => {
        return {
          linkId: lineLink(l),
          ...named(told(l.before)),
          reason: l.reason,
          by: who(names, l.by),
          at: l.at.toISOString(),
        }
      })
      .reverse(),
    // « Écartées par le client (n) » (D3 v232 1): a reading's proposal the team set aside, still
    // aside, with who, when and the team's reason; « Valider quand même » is compliance's gesture.
    discardedByClient: discardedRows
      .map((r) => {
        const d = teamDiscards.get(r.id) as LinkLine
        const title = discardedTitles.find((x) => x.id === r.sourceDocumentId)?.title ?? null
        return {
          linkId: r.id,
          // The row as it stands, named from the graph or the history.
          ...(() => {
            const from = (r.fromPersonId ?? r.fromOrganisationId) as string
            const to = r.toOrganisationId as string
            return {
              from,
              to,
              type: r.type as string,
              percentBp: r.percentageBp,
              fromName: personName.get(from) ?? parties.get(from) ?? null,
              toName: personName.get(to) ?? parties.get(to) ?? null,
            }
          })(),
          source:
            r.sourceDocumentId && title
              ? {
                  documentId: r.sourceDocumentId,
                  title,
                  page: discardedPages.get(r.id) ?? r.sourcePage,
                }
              : null,
          reason: d.reason,
          by: declarer(d.by),
          at: d.at.toISOString(),
        }
      })
      .sort((a, b) => b.at.localeCompare(a.at)),
    // The box « Déclarés par le client » (D3 v224): « 1 à décider », « 1 chez le client ».
    declarations: {
      toDecide: declared.length + statusesToDecide,
      withClient: withClient.length + statusesWithClient,
      accepted: graph.links.filter((l) => l.status === 'validated' && l.declaredAt).length,
    },
    // « Aucune proposition à valider. 2 validées, 1 corrigée, 1 écartée. » (D3 v210 state 7).
    proposals: {
      validated: lines.filter((l) => l.action === 'file.link_validated').length,
      corrected: corrections.size,
      setAside: setAside.length,
      open: proposals.length,
    },
    beneficialOwners: owners.map((o) => ({
      personId: o.personId,
      name: personName.get(o.personId) ?? null,
      path: o.linkIds,
      paths: o.paths,
      sharePercentBp: o.shareBp,
      capitalBp: o.capitalBp,
      votesBp: o.votesBp,
      basis: o.basis,
      legalRepresentative: representatives.has(o.personId),
      decision: o.decision,
      decidedBy: who(names, o.decidedBy),
      decidedAt: o.decidedAt?.toISOString() ?? null,
      reason: o.reason,
      reopened: o.reopened
        ? {
            decision: o.reopened.decision,
            decidedBy: who(names, o.reopened.decidedBy),
            decidedAt: o.reopened.decidedAt?.toISOString() ?? null,
            shareBp: o.reopened.shareBp,
            changes: changesOf(o),
          }
        : null,
      cancelled: o.cancelled
        ? {
            decision: o.cancelled.decision,
            decidedBy: who(names, o.cancelled.decidedBy),
            decidedAt: o.cancelled.decidedAt?.toISOString() ?? null,
            cancelledBy: who(names, o.cancelled.cancelledBy),
            cancelledAt: o.cancelled.cancelledAt?.toISOString() ?? null,
          }
        : null,
    })),
    pending: pending.map((personId) => ({ personId, name: personName.get(personId) ?? null })),
    linkReports,
    entityStatuses,
    // A link back with the team keeps block 1 open (D3 v224 state 3, « tant qu'un lien attend le
    // client »), though compliance has nothing to do on it.
    open: decidable
      ? {
          links:
            proposals.length +
            declared.length +
            withClient.length +
            reportsOpen +
            statusesToDecide +
            statusesWithClient,
          owners: undecided.length,
        }
      : { links: 0, owners: 0 },
  }
}

export type Ownership = NonNullable<Awaited<ReturnType<typeof ownershipOf>>>

/** Blocks 1 and 2's open items: a proposal to decide, a candidate to decide. Never stored. */
export const ownershipOpen = (o: Ownership | null) => (o ? o.open.links + o.open.owners : 0)

/** GET `files/{id}/ownership`: compliance alone; anyone else learns nothing of the file. */
export async function getOwnership(db: Database, rights: Rights, fileId: string, now: Date) {
  if (!isUuid(fileId)) return notFound()
  const allowed = await authorize(db, rights, 'screening.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  if (!file) return notFound()
  const ownership = await ownershipOf(db, file, now)
  return ownership ? ok(ownership) : invalid({ holder: 'not_an_entity' })
}

type Context = {
  tx: Tx
  file: typeof t.investorFile.$inferSelect
  subject: string
  links: GraphLink[]
  nodes: Set<string>
}

/** One decision of blocks 1 or 2: compliance, a file in review, an entity's; then the read. */
async function decide(
  db: Database,
  w: Writer,
  fileId: string,
  write: (c: Context) => Promise<Outcome<null>>,
): Promise<Outcome<Ownership>> {
  if (!isUuid(fileId)) return notFound()
  const allowed = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  const written = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (!(await decidableFor(tx, file, 'ownership'))) return wrongStatus(file.status)
    const subject = await subjectOf(tx, file.holderId)
    if (!subject) return invalid({ holder: 'not_an_entity' })
    const graph = await loadGraph(tx, subject, w.now)
    return write({
      tx,
      file,
      subject,
      links: graph.links,
      nodes: new Set(graph.nodes.map((n) => n.id)),
    })
  })
  if (!written.ok) return written
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  const ownership = file ? await ownershipOf(db, file, w.now) : null
  return ownership ? ok(ownership) : notFound()
}

const reasonOf = (input: unknown) => (typeof input === 'string' ? input.trim() : '')
function reasonRequired(input: unknown): string | Record<string, string> {
  const reason = reasonOf(input)
  if (!reason) return { reason: 'required' }
  if (reason.length > REASON_MAX) return { reason: 'too_long' }
  return reason
}

/** Block 1's natures: a legal representative's powers are accepted in block 4 only. */
const asType = (v: unknown) => GRAPH_TYPES.find((x) => x === v) as LinkType | undefined
const carriesShare = (type: LinkType) => (SHARE_TYPES as readonly string[]).includes(type)

/** A percentage in basis points, required for a share, none otherwise. */
function percentOf(type: LinkType, v: unknown): number | null | Record<string, string> {
  if (!carriesShare(type))
    return v === undefined || v === null ? null : { percentBp: 'not_for_type' }
  if (typeof v !== 'number' || !Number.isInteger(v)) return { percentBp: 'required' }
  if (v <= 0 || v > 10_000) return { percentBp: 'out_of_range' }
  return v
}

const snapshot = (l: GraphLink) => ({
  linkId: l.id,
  type: l.type,
  percentBp: l.percentBp,
  status: l.status,
  from: l.fromPersonId ?? l.fromOrganisationId,
  to: l.toOrganisationId,
})

async function line(
  c: Context,
  w: Writer,
  e: {
    action: string
    before?: Record<string, unknown> | null
    after?: Record<string, unknown> | null
    reason?: string | null
    /** A line whose reason the entity's team reads on its page (D1 (suite) v62). */
    teamReads?: boolean
  },
) {
  await record(c.tx, w, {
    subjectType: 'investor_file',
    subjectId: c.file.id,
    holderId: c.file.holderId,
    action: e.action,
    before: e.before ?? null,
    after: e.after ?? null,
    reason: e.reason ?? null,
    staffOnly: !e.teamReads,
  })
}

/** The assistant's proposal behind a link read from a document: accepted or rejected with it. */
async function settleProposal(tx: Tx, w: Writer, linkId: string, status: 'accepted' | 'rejected') {
  await tx
    .update(t.aiProposal)
    .set({ status, decidedBy: w.rights.userId, decidedAt: w.now })
    .where(
      and(
        eq(t.aiProposal.tool, 'graph.propose_relationship'),
        eq(t.aiProposal.status, 'proposed'),
        sql`${t.aiProposal.content}->>'relationshipId' = ${linkId}`,
      ),
    )
}

/** A link of block 1: an officer's powers are block 4's (« 4. Pouvoirs »), never decided here. */
const linkOf = (c: Context, id: unknown) =>
  isUuid(id)
    ? c.links.find((l) => l.id === id && (GRAPH_TYPES as readonly string[]).includes(l.type))
    : undefined

/**
 * The families of shares that cannot pass 100 % of one entity: the units' owners (capital and
 * bare ownership), their users (capital and usufruct), the votes. A link that would take a family
 * of validated links above 100 % is refused (`percentBp: over_total`).
 */
const FAMILIES: readonly (readonly LinkType[])[] = [
  ['owns_capital', 'bare_ownership'],
  ['owns_capital', 'usufruct'],
  ['owns_voting_rights'],
]
function overTotal(
  c: Context,
  to: string,
  type: LinkType,
  percent: number | null,
  except: string | null,
) {
  if (percent === null) return false
  return FAMILIES.some(
    (family) =>
      family.includes(type) &&
      c.links
        .filter(
          (l) =>
            l.id !== except &&
            l.status === 'validated' &&
            l.toOrganisationId === to &&
            family.includes(l.type),
        )
        .reduce((sum, l) => sum + (l.percentBp ?? 0), percent) > 10_000,
  )
}

/** « Valider » a proposal of block 1. */
export function validateLink(db: Database, w: Writer, fileId: string, input: { linkId?: unknown }) {
  return decide(db, w, fileId, async (c) => {
    const link = linkOf(c, input.linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    if (link.status !== 'proposed') return invalid({ linkId: 'already_validated' })
    if (overTotal(c, link.toOrganisationId, link.type, link.percentBp, link.id)) {
      return invalid({ percentBp: 'over_total' })
    }
    await c.tx
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(eq(t.relationship.id, link.id))
    if (link.proposedBy === 'reading') await settleProposal(c.tx, w, link.id, 'accepted')
    await line(c, w, {
      action: 'file.link_validated',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'validated' },
    })
    return ok(null)
  })
}

/**
 * « Corriger » a proposal, or « Modifier » a validated link: its nature and its percentage. What
 * compliance corrects is validated by it; a change to a validated link re-opens the decisions on
 * the owners whose chain it is in (computed, `owners.ts`).
 */
export function correctLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; type?: unknown; percentBp?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const link = linkOf(c, input.linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    // A declaration is accepted or refused, never changed by compliance (D3 v224: « Pour changer
    // le lien, le refuser avec un motif, ou ajouter le vôtre »).
    if (link.status !== 'proposed' && link.status !== 'validated') {
      return invalid({ linkId: 'declared' })
    }
    // A link the team reported is answered from its report (D3 v232 2 bis to 2 quater).
    if (await reportedOpen(c, link.id)) return invalid({ linkId: 'reported' })
    const type = asType(input.type)
    if (!type) return invalid({ type: 'required' })
    const percent = percentOf(type, input.percentBp)
    if (percent !== null && typeof percent === 'object') return invalid(percent)
    if (type === link.type && percent === link.percentBp && link.status === 'validated') {
      return invalid({ link: 'unchanged' })
    }
    if (
      type !== link.type &&
      c.links.some(
        (l) =>
          l.id !== link.id &&
          l.type === type &&
          l.toOrganisationId === link.toOrganisationId &&
          (l.fromPersonId ?? l.fromOrganisationId) ===
            (link.fromPersonId ?? link.fromOrganisationId),
      )
    ) {
      return invalid({ link: 'exists' })
    }
    if (overTotal(c, link.toOrganisationId, type, percent, link.id)) {
      return invalid({ percentBp: 'over_total' })
    }
    await c.tx
      .update(t.relationship)
      .set({
        type,
        percentageBp: percent,
        status: 'validated',
        validatedBy: w.rights.userId,
        validatedAt: w.now,
      })
      .where(eq(t.relationship.id, link.id))
    if (link.status === 'proposed' && link.proposedBy === 'reading') {
      await settleProposal(c.tx, w, link.id, 'accepted')
    }
    await line(c, w, {
      action: 'file.link_corrected',
      before: snapshot(link),
      after: { ...snapshot(link), type, percentBp: percent, status: 'validated' },
    })
    return ok(null)
  })
}

/** « Écarter » a proposal, with a reason: it leaves the graph, its line stays in the history. */
export function setAsideLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const link = linkOf(c, input.linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    if (link.status !== 'proposed') return invalid({ linkId: 'already_validated' })
    const reason = reasonRequired(input.reason)
    if (typeof reason === 'object') return invalid(reason)
    await c.tx
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(eq(t.relationship.id, link.id))
    if (link.proposedBy === 'reading') await settleProposal(c.tx, w, link.id, 'rejected')
    await line(c, w, {
      action: 'file.link_set_aside',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'rejected' },
      reason,
    })
    return ok(null)
  })
}

/**
 * « Retirer » a validated link, with a reason. The decisions on owners whose chain held it
 * re-open (computed); the link is kept, rejected, for the history.
 */
export function removeLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    // A legal representative compliance added here is removed here too (D3 v216 state 10: « le
    // lien se corrige ou se retire au bloc 1 »); any other officer's power is block 4's.
    const link =
      linkOf(c, input.linkId) ??
      (isUuid(input.linkId)
        ? c.links.find(
            (l) =>
              l.id === input.linkId &&
              l.type === 'legal_representative' &&
              l.proposedBy === 'staff',
          )
        : undefined)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    // Such a representative may wait on block 4's decision (proposed again once one is cancelled).
    const waiting =
      link.type === 'legal_representative' &&
      link.proposedBy === 'staff' &&
      link.status === 'proposed'
    if (link.status !== 'validated' && !waiting) return invalid({ linkId: 'not_validated' })
    if (await reportedOpen(c, link.id)) return invalid({ linkId: 'reported' })
    const reason = reasonRequired(input.reason)
    if (typeof reason === 'object') return invalid(reason)
    await c.tx
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(eq(t.relationship.id, link.id))
    await line(c, w, {
      action: 'file.link_removed',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'rejected' },
      reason,
    })
    return ok(null)
  })
}

/** A declaration's refusal: the reason the team reads on the link (D3 v224 state 3). */
export const REFUSAL_MAX = 2000

/** A link the entity's team declared: block 1's natures and the subscriber's representative. */
// The row as compliance read it: still declared, the same nature and share. Another file's
// decision or the team's correction since (a link may sit in two graphs) leaves it untouched.
const asDeclared = (link: GraphLink) =>
  and(
    eq(t.relationship.id, link.id),
    eq(t.relationship.status, 'declared'),
    eq(t.relationship.type, link.type),
    link.percentBp === null
      ? isNull(t.relationship.percentageBp)
      : eq(t.relationship.percentageBp, link.percentBp),
  )

/**
 * The link as this file read it: the same status, nature and share. A link may sit in two graphs,
 * and the file's lock is the file's only: a change made meanwhile through the other is never
 * overwritten (the report's gestures, D3 v232 and v238).
 */
const asRead = (link: GraphLink) =>
  and(
    eq(t.relationship.id, link.id),
    eq(t.relationship.status, link.status as 'validated' | 'declared'),
    eq(t.relationship.type, link.type),
    link.percentBp === null
      ? isNull(t.relationship.percentageBp)
      : eq(t.relationship.percentageBp, link.percentBp),
  )

// The graph's links only: a legal representative the team declares waits for the state D3 draws
// for it (part B); accepting it here would make a signatory without block 4's gate on its piece.
const declaredOf = (c: Context, id: unknown) =>
  isUuid(id)
    ? c.links.find((l) => l.id === id && (GRAPH_TYPES as readonly string[]).includes(l.type))
    : undefined

/**
 * « Accepter » a link the entity's team declared (INV-63, D3 v224 state 2): compliance validates
 * it. It counts from then on for block 2's candidates.
 */
export function acceptLink(db: Database, w: Writer, fileId: string, input: { linkId?: unknown }) {
  return decide(db, w, fileId, async (c) => {
    const link = declaredOf(c, input.linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    if (link.status !== 'declared') return invalid({ linkId: 'not_declared' })
    // Reported by the team before the decision: decided from the report (D3 v238 2).
    if (await reportedOpen(c, link.id)) return invalid({ linkId: 'reported' })
    if (overTotal(c, link.toOrganisationId, link.type, link.percentBp, link.id)) {
      return invalid({ percentBp: 'over_total' })
    }
    const done = await c.tx
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(asDeclared(link))
      .returning({ id: t.relationship.id })
    if (done.length === 0) return invalid({ linkId: 'not_declared' })
    await line(c, w, {
      action: 'file.link_accepted',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'validated' },
    })
    return ok(null)
  })
}

/**
 * « Refuser » a declared link, with a reason the team reads on it (D3 v224 state 3): back with
 * the team `to_correct`, never deleted; it waits there until corrected or removed.
 */
export function refuseLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const link = declaredOf(c, input.linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    if (link.status !== 'declared') return invalid({ linkId: 'not_declared' })
    if (await reportedOpen(c, link.id)) return invalid({ linkId: 'reported' })
    const reason = reasonOf(input.reason)
    if (!reason) return invalid({ reason: 'required' })
    if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
    const done = await c.tx
      .update(t.relationship)
      .set({
        status: 'to_correct',
        refusedBy: w.rights.userId,
        refusedAt: w.now,
        refusedReason: reason,
      })
      .where(asDeclared(link))
      .returning({ id: t.relationship.id })
    if (done.length === 0) return invalid({ linkId: 'not_declared' })
    await line(c, w, {
      action: 'file.link_refused',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'to_correct' },
      reason,
    })
    return ok(null)
  })
}

/** A public source's name: « Liste des valeurs admises sur Euronext Paris » (D3 v232 4 bis). */
export const STATUS_SOURCE_MAX = 300

/** The entity's declared statuses and compliance's decisions on them, inside a decision. */
async function statusesAt(c: Context, organisationId: unknown) {
  if (!isUuid(organisationId) || !c.nodes.has(organisationId)) return null
  const flags = flagsFromLines(await linkLines(c.tx, c.file.id)).get(organisationId)
  const decided = decisionsFromLines(await statusLines(c.tx, c.file.id)).get(organisationId)
  const declared = statusesOf(flags)
  if (declared.length === 0) return null
  return { organisationId, declared, decided, undecided: undecidedOf(flags, decided) }
}

async function statusLine(
  c: Context,
  w: Writer,
  action: string,
  after: Record<string, unknown>,
  reason: string | null = null,
) {
  await record(c.tx, w, {
    subjectType: 'investor_file',
    subjectId: c.file.id,
    holderId: c.file.holderId,
    action,
    before: null,
    after,
    reason,
    // The team reads the answer on the entity, with its date (D1 (suite) v62 2).
    staffOnly: false,
  })
}

/**
 * « Confirmer le statut » (D3 v232 4 bis): the statuses the team declared on an entity it added,
 * still undecided, retained on a piece of the file or a public source and the day it was read.
 * Confirmed, the status stops the branch: no one is sought above the entity.
 */
export function confirmEntityStatus(
  db: Database,
  w: Writer,
  fileId: string,
  input: {
    organisationId?: unknown
    documentId?: unknown
    sourceName?: unknown
    consultedOn?: unknown
  },
) {
  return decide(db, w, fileId, async (c) => {
    const at = await statusesAt(c, input.organisationId)
    if (!at) return invalid({ organisationId: 'no_declared_status' })
    if (at.undecided.length === 0) return invalid({ organisationId: 'already_decided' })
    let source: Record<string, unknown>
    if (input.documentId !== undefined && input.documentId !== null && input.documentId !== '') {
      const [doc] = isUuid(input.documentId)
        ? await c.tx
            .select({ id: t.document.id })
            .from(t.document)
            .where(
              and(
                eq(t.document.id, input.documentId),
                eq(t.document.holderId, c.file.holderId),
                isNull(t.document.deletedAt),
              ),
            )
        : []
      if (!doc) return invalid({ documentId: 'not_the_holders' })
      source = { kind: 'document', documentId: doc.id }
    } else {
      const errors: Record<string, string> = {}
      const name = reasonOf(input.sourceName)
      if (!name) errors.sourceName = 'required'
      else if (name.length > STATUS_SOURCE_MAX) errors.sourceName = 'too_long'
      const day = typeof input.consultedOn === 'string' ? input.consultedOn : ''
      if (!day) errors.consultedOn = 'required'
      else if (!isDay(day)) errors.consultedOn = 'invalid'
      // Today in Paris: between midnight and one, the UTC day is still yesterday.
      else if (day > parisDay(w.now)) errors.consultedOn = 'in_the_future'
      if (Object.keys(errors).length > 0) return invalid(errors)
      source = { kind: 'public', name, consultedOn: day }
    }
    await statusLine(c, w, ENTITY_STATUS_CONFIRMED, {
      organisationId: at.organisationId,
      statuses: at.undecided,
      source,
    })
    return ok(null)
  })
}

/**
 * « Ne pas retenir » (D3 v232 4 ter): the undecided statuses do not count, with a reason the team
 * reads on the entity. The branch is incomplete until the team says who holds the entity; nothing
 * is deleted, and the team cannot declare the same status again.
 */
export function notRetainEntityStatus(
  db: Database,
  w: Writer,
  fileId: string,
  input: { organisationId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const at = await statusesAt(c, input.organisationId)
    if (!at) return invalid({ organisationId: 'no_declared_status' })
    if (at.undecided.length === 0) return invalid({ organisationId: 'already_decided' })
    const reason = reasonOf(input.reason)
    if (!reason) return invalid({ reason: 'required' })
    if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
    await statusLine(
      c,
      w,
      ENTITY_STATUS_NOT_RETAINED,
      { organisationId: at.organisationId, statuses: at.undecided },
      reason,
    )
    return ok(null)
  })
}

/** « Annuler » a confirmed status (D3 v232 4 bis): back to undecided while the file is in review. */
export function cancelEntityStatus(
  db: Database,
  w: Writer,
  fileId: string,
  input: { organisationId?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const at = await statusesAt(c, input.organisationId)
    if (!at) return invalid({ organisationId: 'no_declared_status' })
    const confirmed = at.declared.filter((s) => at.decided?.get(s)?.kind === 'confirmed')
    if (confirmed.length === 0) return invalid({ organisationId: 'not_confirmed' })
    await statusLine(c, w, ENTITY_STATUS_CANCELLED, {
      organisationId: at.organisationId,
      statuses: confirmed,
    })
    return ok(null)
  })
}

/**
 * Compliance's « Valider quand même » of a reading's proposal the entity's team discarded (D3 v232
 * 1 bis, #1217): a discard does not bind compliance. The proposal is validated and back in the
 * graph; the line keeps the discard, and its reason is the team's to read on the link (not
 * staff-only).
 */
export const LINK_VALIDATED_ANYWAY = 'file.link_validated_anyway'

/** The team's discard of a reading's proposal (INV-63, `file.link_discarded`). */
export const LINK_TEAM_DISCARDED = 'file.link_discarded'

/** A reading's proposal the team discarded and that is still aside, in this entity's graph. */
async function discardedOf(c: Context, id: unknown) {
  if (!isUuid(id)) return undefined
  const into = [c.subject, ...[...c.nodes].filter((n) => n !== c.subject)]
  const [row] = await c.tx
    .select()
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.id, id as string),
        inArray(t.relationship.toOrganisationId, into),
        sql`${t.relationship.removedAt} IS NOT NULL`,
        eq(t.relationship.proposedBy, 'reading'),
        eq(t.relationship.status, 'proposed'),
      ),
    )
  if (!row || !(GRAPH_TYPES as readonly string[]).includes(row.type)) return undefined
  // Discarded by this entity's team, on this file: a link may sit in two graphs.
  const [said] = await c.tx
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, c.file.id),
        eq(t.timelineEvent.action, LINK_TEAM_DISCARDED),
        sql`${t.timelineEvent.after}->>'linkId' = ${row.id}`,
      ),
    )
    .limit(1)
  return said ? row : undefined
}

export function validateDiscarded(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const row = await discardedOf(c, input.linkId)
    if (!row) return invalid({ linkId: 'not_discarded' })
    const reason = reasonOf(input.reason)
    if (!reason) return invalid({ reason: 'required' })
    if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
    const type = row.type as LinkType
    const to = row.toOrganisationId as string
    const from = row.fromPersonId ?? row.fromOrganisationId
    // The graph takes it back as any validation would: no twin, no loop, no share past 100 %.
    if (
      c.links.some(
        (l) =>
          l.type === type &&
          l.toOrganisationId === to &&
          (l.fromPersonId ?? l.fromOrganisationId) === from,
      )
    )
      return invalid({ link: 'exists' })
    if (row.fromOrganisationId && closesCycle(c.links, row.fromOrganisationId, to))
      return invalid({ to: 'cycle' })
    if (overTotal(c, to, type, row.percentageBp, null)) return invalid({ percentBp: 'over_total' })
    const done = await c.tx
      .update(t.relationship)
      .set({
        status: 'validated',
        validatedBy: w.rights.userId,
        validatedAt: w.now,
        removedAt: null,
      })
      .where(
        and(
          eq(t.relationship.id, row.id),
          eq(t.relationship.status, 'proposed'),
          sql`${t.relationship.removedAt} IS NOT NULL`,
        ),
      )
      .returning({ id: t.relationship.id })
    if (done.length === 0) return invalid({ linkId: 'not_discarded' })
    await settleProposal(c.tx, w, row.id, 'accepted')
    const told = {
      linkId: row.id,
      type,
      percentBp: row.percentageBp,
      from,
      to,
    }
    await record(c.tx, w, {
      subjectType: 'investor_file',
      subjectId: c.file.id,
      holderId: c.file.holderId,
      action: LINK_VALIDATED_ANYWAY,
      before: { ...told, status: 'proposed', removed: true },
      after: { ...told, status: 'validated' },
      reason,
      // The team reads the reason on the link (« Paul Estève le lit sur ce lien »).
      staffOnly: false,
    })
    return ok(null)
  })
}

type NewPerson = { firstNames?: unknown; lastName?: unknown }
type NewOrganisation = { legalName?: unknown; legalForm?: unknown; country?: unknown }

const text = (v: unknown, max = 200) =>
  typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null
const COUNTRY = /^[A-Z]{2}$/
const asObject = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** Whether the team's report on this link is open: the link is then answered from the report. */
async function reportedOpen(c: Context, linkId: string) {
  return (await registryReportsOf(c.tx, c.file.id)).some(
    (r) => r.state === 'open' && r.link?.id === linkId,
  )
}

/**
 * A report of the team on a link of the graph (INV-63, D3 v232 2), open on this file, and its link
 * as block 1 reads it: a read link compliance validated, or one the team declared and compliance
 * has not decided yet (D3 v238), which the report's gestures then decide.
 */
async function reportedLinkOf(c: Context, reportId: unknown) {
  const id = reportIdOf(reportId)
  if (!id) return invalid({ reportId: 'required' })
  const report = (await registryReportsOf(c.tx, c.file.id)).find((r) => r.id === id)
  if (!report?.link) return notFound()
  if (report.state !== 'open') return invalid({ report: 'closed' })
  const link = linkOf(c, report.link.id)
  if (!link || (link.status !== 'validated' && link.status !== 'declared'))
    return invalid({ linkId: 'not_in_the_graph' })
  return ok({
    report: report as RegistryReport & { link: NonNullable<RegistryReport['link']> },
    link,
  })
}

const toldOf = (l: {
  fromPersonId: string | null
  fromOrganisationId: string | null
  type: string
  percentBp: number | null
}): ToldLink => ({
  from: l.fromPersonId ?? l.fromOrganisationId,
  type: l.type,
  percentBp: l.percentBp,
})

/** The report's closing, which the team reads (« Corrigé par 1vest le … », « Retiré … »). */
async function closeLinkReport(c: Context, w: Writer, reportId: string, outcome: LinkOutcome) {
  await record(c.tx, w, {
    subjectType: 'investor_file',
    subjectId: c.file.id,
    holderId: c.file.holderId,
    action: REGISTRY_CORRECTED,
    after: { reportId, link: outcome },
  })
  await closeIfLast(c.tx, w, c.file.id)
}

/**
 * « Corriger le lien » from a report (D3 v232 2 bis): what the report names as inexact, retained
 * on a piece (the report's own or one of the file's accepted): « Qui » (a node of the graph, or a
 * new person or entity), the nature, the percentage. The link is then validated by compliance; the
 * report closes, and the decisions of block 2 on its chain re-open as for any correction.
 */
export function correctReportedLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: {
    reportId?: unknown
    from?: unknown
    newPerson?: unknown
    newOrganisation?: unknown
    type?: unknown
    percentBp?: unknown
    documentId?: unknown
  },
) {
  return decide(db, w, fileId, async (c) => {
    const found = await reportedLinkOf(c, input.reportId)
    if (!found.ok) return found
    const { report, link } = found.value
    const named = report.link.inexact
    if (!named.some((x) => x !== 'missing')) return invalid({ reportId: 'nothing_to_correct' })
    const refused: Record<string, string> = {}
    // The nature, if named; else the link's. A share's percentage follows its nature.
    const type = named.includes('nature') ? asType(input.type) : link.type
    if (!type) refused.type = 'required'
    let percent: number | null = link.percentBp
    if (type && (named.includes('nature') || named.includes('percent'))) {
      const p = percentOf(type, input.percentBp)
      if (p !== null && typeof p === 'object') Object.assign(refused, p)
      else percent = p
    } else if (type && !carriesShare(type)) percent = null
    // « Qui »: one of a node of the graph, a new person, a new entity.
    let fromPersonId = link.fromPersonId
    let fromOrganisationId = link.fromOrganisationId
    let created: 'person' | 'organisation' | null = null
    if (named.includes('who')) {
      const given = [input.from, input.newPerson, input.newOrganisation].filter(
        (v) => v !== undefined && v !== null,
      )
      if (given.length !== 1) refused.from = 'required'
      else if (input.from !== undefined && input.from !== null) {
        if (!isUuid(input.from) || !c.nodes.has(input.from) || input.from === c.subject)
          refused.from = 'not_in_the_graph'
        else {
          const [person] = await c.tx
            .select({ id: t.person.id })
            .from(t.person)
            .where(eq(t.person.id, input.from))
          fromPersonId = person ? person.id : null
          fromOrganisationId = person ? null : input.from
        }
      } else if (input.newPerson !== undefined && input.newPerson !== null) {
        const p = asObject(input.newPerson) as NewPerson
        if (!text(p.firstNames) || !text(p.lastName)) refused.newPerson = 'name_required'
      } else {
        const o = asObject(input.newOrganisation) as NewOrganisation
        const country = typeof o.country === 'string' ? o.country.toUpperCase() : null
        if (!text(o.legalName)) refused.newOrganisation = 'name_required'
        else if (country !== null && !COUNTRY.test(country)) refused.newOrganisation = 'country'
      }
    }
    const documentId = reportIdOf(input.documentId)
    if (!documentId) refused.documentId = 'required'
    else if (!(await piecesFor(c.tx, c.file.id, c.file.holderId, report)).includes(documentId))
      refused.documentId = 'unknown'
    if (Object.keys(refused).length > 0 || !type || !documentId) return invalid(refused)
    // A new person or entity is created once every other field holds.
    if (named.includes('who') && !input.from) {
      if (input.newPerson) {
        const p = input.newPerson as NewPerson
        const [person] = await c.tx
          .insert(t.person)
          .values({
            firstNames: text(p.firstNames) as string,
            lastName: text(p.lastName) as string,
          })
          .returning({ id: t.person.id })
        fromPersonId = person?.id ?? null
        fromOrganisationId = null
        created = 'person'
      } else {
        const o = input.newOrganisation as NewOrganisation
        const country = typeof o.country === 'string' ? o.country.toUpperCase() : null
        const [org] = await c.tx
          .insert(t.organisation)
          .values({
            kind: 'legal_entity',
            legalName: text(o.legalName) as string,
            legalForm: text(o.legalForm),
            jurisdiction: country,
          })
          .returning({ id: t.organisation.id })
        fromPersonId = null
        fromOrganisationId = org?.id ?? null
        created = 'organisation'
      }
    }
    const from = fromPersonId ?? fromOrganisationId
    const to = link.toOrganisationId
    const after = { fromPersonId, fromOrganisationId, type, percentBp: percent }
    const before = toldOf(link)
    // Unchanged is « Garder le lien », or « Accepter tel quel » for a declared one (D3 v238).
    if (from === before.from && type === link.type && percent === link.percentBp)
      return invalid({ link: 'unchanged' })
    if (
      c.links.some(
        (l) =>
          l.id !== link.id &&
          l.type === type &&
          l.toOrganisationId === to &&
          (l.fromPersonId ?? l.fromOrganisationId) === from,
      )
    )
      return invalid({ link: 'exists' })
    if (fromOrganisationId && closesCycle(c.links, fromOrganisationId, to))
      return invalid({ to: 'cycle' })
    if (overTotal(c, to, type, percent, link.id)) return invalid({ percentBp: 'over_total' })
    // The page of the report's own piece, when the correction rests on it (« page 3 »).
    const page = report.document?.id === documentId ? report.link.page : null
    const corrected = await c.tx
      .update(t.relationship)
      .set({
        fromPersonId,
        fromOrganisationId,
        type,
        percentageBp: percent,
        sourceDocumentId: documentId,
        sourcePage: page,
        status: 'validated',
        validatedBy: w.rights.userId,
        validatedAt: w.now,
      })
      .where(asRead(link))
      .returning({ id: t.relationship.id })
    if (corrected.length === 0) return invalid({ linkId: 'changed' })
    await line(c, w, {
      action: 'file.link_corrected',
      before: snapshot(link),
      after: {
        ...snapshot(link),
        from,
        type,
        percentBp: percent,
        status: 'validated',
        reportId: report.id,
        ...(created ? { created } : {}),
      },
    })
    await closeLinkReport(c, w, report.id, {
      linkId: link.id,
      removed: false,
      before,
      after: toldOf(after),
      documentId,
      // « Corrigé et accepté par 1vest » when the link was a declaration (D3 v238 2).
      ...(link.status === 'declared' ? { declared: true } : {}),
    })
    return ok(null)
  })
}

/**
 * « Retirer le lien » from a report that says the link does not exist (D3 v232 2 quater): the
 * reason prefilled with the team's text, to take up. The link leaves the graph, kept rejected for
 * the history; the report closes (« Retiré par 1vest le … »).
 */
export function removeReportedLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const found = await reportedLinkOf(c, input.reportId)
    if (!found.ok) return found
    const { report, link } = found.value
    if (!report.link.inexact.includes('missing')) return invalid({ reportId: 'not_missing' })
    const reason = reasonRequired(input.reason)
    if (typeof reason === 'object') return invalid(reason)
    const removed = await c.tx
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(asRead(link))
      .returning({ id: t.relationship.id })
    if (removed.length === 0) return invalid({ linkId: 'changed' })
    await line(c, w, {
      action: 'file.link_removed',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'rejected', reportId: report.id },
      reason,
      // « Retiré par 1vest le … » and its reason, read by the team (D1 (suite) v62 21 b).
      teamReads: true,
    })
    await closeLinkReport(c, w, report.id, {
      linkId: link.id,
      removed: true,
      before: toldOf(link),
      after: null,
      documentId: null,
      ...(link.status === 'declared' ? { declared: true } : {}),
    })
    return ok(null)
  })
}

/** A report on a link the team declared, open, and its link still declared (D3 v238). */
async function reportedDeclaredOf(c: Context, reportId: unknown) {
  const found = await reportedLinkOf(c, reportId)
  if (!found.ok) return found
  if (found.value.link.status !== 'declared') return invalid({ linkId: 'not_declared' })
  return found
}

/**
 * « Accepter tel quel » (D3 v238 2): a link the team declared then reported, accepted as declared,
 * with an answer the team reads (required). The declaration is validated and the report closes in
 * the same transaction (rule 7).
 */
export function acceptReportedLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; answer?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const found = await reportedDeclaredOf(c, input.reportId)
    if (!found.ok) return found
    const { report, link } = found.value
    const answer = reasonOf(input.answer)
    if (!answer) return invalid({ answer: 'required' })
    if (answer.length > REFUSAL_MAX) return invalid({ answer: 'too_long' })
    if (overTotal(c, link.toOrganisationId, link.type, link.percentBp, link.id)) {
      return invalid({ percentBp: 'over_total' })
    }
    const done = await c.tx
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: w.rights.userId, validatedAt: w.now })
      .where(asDeclared(link))
      .returning({ id: t.relationship.id })
    if (done.length === 0) return invalid({ linkId: 'not_declared' })
    await line(c, w, {
      action: 'file.link_accepted',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'validated', reportId: report.id },
    })
    await record(c.tx, w, {
      subjectType: 'investor_file',
      subjectId: c.file.id,
      holderId: c.file.holderId,
      action: REGISTRY_RETAINED,
      after: { reportId: report.id, accepted: true },
      reason: answer,
    })
    await closeIfLast(c.tx, w, c.file.id)
    return ok(null)
  })
}

/**
 * « Refuser » a link the team declared then reported (D3 v238 2): the reason prefilled from the
 * report, to take up; the link goes back to the team « à corriger » (v224 state 3), never
 * deleted, and the report closes with the refusal.
 */
export function refuseReportedLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reportId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const found = await reportedDeclaredOf(c, input.reportId)
    if (!found.ok) return found
    const { report, link } = found.value
    const reason = reasonOf(input.reason)
    if (!reason) return invalid({ reason: 'required' })
    if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
    const done = await c.tx
      .update(t.relationship)
      .set({
        status: 'to_correct',
        refusedBy: w.rights.userId,
        refusedAt: w.now,
        refusedReason: reason,
      })
      .where(asDeclared(link))
      .returning({ id: t.relationship.id })
    if (done.length === 0) return invalid({ linkId: 'not_declared' })
    await line(c, w, {
      action: 'file.link_refused',
      before: snapshot(link),
      after: { ...snapshot(link), status: 'to_correct', reportId: report.id },
      reason,
    })
    await closeLinkReport(c, w, report.id, {
      linkId: link.id,
      removed: false,
      before: toldOf(link),
      after: null,
      documentId: null,
      declared: true,
      refused: true,
    })
    return ok(null)
  })
}

/**
 * « Ajouter une personne ou une entité »: a link of compliance's own, from a node of the graph or
 * from a new person or entity, to the entity or an entity of the graph. Validated at once,
 * `proposed_by = staff`; it may rest on one of the holder's documents.
 */
export function addLink(
  db: Database,
  w: Writer,
  fileId: string,
  input: {
    from?: unknown
    newPerson?: unknown
    newOrganisation?: unknown
    to?: unknown
    type?: unknown
    percentBp?: unknown
    sourceDocumentId?: unknown
  },
) {
  return decide(db, w, fileId, async (c) => {
    // The six natures of D3 v210's panel: block 1's, and the entity's legal representative.
    const type = LINK_TYPES.find((x) => x === input.type) as LinkType | undefined
    if (!type) return invalid({ type: 'required' })
    const percent = percentOf(type, input.percentBp)
    if (percent !== null && typeof percent === 'object') return invalid(percent)
    if (
      !isUuid(input.to) ||
      !(input.to === c.subject || c.links.some((l) => l.fromOrganisationId === input.to))
    ) {
      return invalid({ to: 'not_in_the_graph' })
    }
    // A legal representative is the subscriber's, a person (the rules' fallback, block 4's powers).
    if (type === 'legal_representative') {
      if (input.to !== c.subject) return invalid({ to: 'not_the_subscriber' })
      if (input.newOrganisation !== undefined && input.newOrganisation !== null) {
        return invalid({ from: 'not_a_person' })
      }
    }
    const to = input.to
    const given = [input.from, input.newPerson, input.newOrganisation].filter(
      (v) => v !== undefined && v !== null,
    )
    if (given.length !== 1) return invalid({ from: 'required' })
    let fromPersonId: string | null = null
    let fromOrganisationId: string | null = null
    if (input.from !== undefined && input.from !== null) {
      if (!isUuid(input.from) || !c.nodes.has(input.from) || input.from === c.subject) {
        return invalid({ from: 'not_in_the_graph' })
      }
      const [person] = await c.tx
        .select({ id: t.person.id })
        .from(t.person)
        .where(eq(t.person.id, input.from))
      if (person) fromPersonId = person.id
      else if (type === 'legal_representative') return invalid({ from: 'not_a_person' })
      else fromOrganisationId = input.from
    } else if (input.newPerson) {
      const p = input.newPerson as NewPerson
      const firstNames = text(p.firstNames)
      const lastName = text(p.lastName)
      if (!firstNames || !lastName) return invalid({ newPerson: 'name_required' })
      const [person] = await c.tx
        .insert(t.person)
        .values({ firstNames, lastName })
        .returning({ id: t.person.id })
      fromPersonId = person?.id ?? null
    } else {
      const o = input.newOrganisation as NewOrganisation
      const legalName = text(o.legalName)
      if (!legalName) return invalid({ newOrganisation: 'name_required' })
      const country = typeof o.country === 'string' ? o.country.toUpperCase() : null
      if (country !== null && !COUNTRY.test(country)) return invalid({ newOrganisation: 'country' })
      const [org] = await c.tx
        .insert(t.organisation)
        .values({
          kind: 'legal_entity',
          legalName,
          legalForm: text(o.legalForm),
          jurisdiction: country,
        })
        .returning({ id: t.organisation.id })
      fromOrganisationId = org?.id ?? null
    }
    if (fromPersonId === null && fromOrganisationId === null) return invalid({ from: 'required' })
    if (fromOrganisationId && closesCycle(c.links, fromOrganisationId, to))
      return invalid({ to: 'cycle' })
    const from = fromPersonId ?? fromOrganisationId
    if (
      c.links.some(
        (l) =>
          l.type === type &&
          l.toOrganisationId === to &&
          (l.fromPersonId ?? l.fromOrganisationId) === from,
      )
    ) {
      return invalid({ link: 'exists' })
    }
    if (overTotal(c, to, type, percent, null)) return invalid({ percentBp: 'over_total' })
    let sourceDocumentId: string | null = null
    if (input.sourceDocumentId !== undefined && input.sourceDocumentId !== null) {
      if (!isUuid(input.sourceDocumentId)) return invalid({ sourceDocumentId: 'not_the_holders' })
      const [doc] = await c.tx
        .select({ id: t.document.id })
        .from(t.document)
        .where(
          and(eq(t.document.id, input.sourceDocumentId), eq(t.document.holderId, c.file.holderId)),
        )
      if (!doc) return invalid({ sourceDocumentId: 'not_the_holders' })
      sourceDocumentId = doc.id
    }
    const [added] = await c.tx
      .insert(t.relationship)
      .values({
        fromPersonId,
        fromOrganisationId,
        toOrganisationId: to,
        type,
        percentageBp: percent,
        sourceDocumentId,
        status: 'validated',
        proposedBy: 'staff',
        validatedBy: w.rights.userId,
        validatedAt: w.now,
      })
      .returning({ id: t.relationship.id })
    await line(c, w, {
      action: 'file.link_added',
      after: {
        linkId: added?.id,
        type,
        percentBp: percent,
        status: 'validated',
        from,
        to,
        created: input.from ? null : fromPersonId ? 'person' : 'organisation',
      },
    })
    return ok(null)
  })
}

/** The owners as the graph and the decisions give them now, inside the decision's transaction. */
async function ownersNow(c: Context, w: Writer) {
  return ownersOf(
    c.subject,
    c.links,
    await decisionsOf(c.tx, c.subject, w.now),
    correctedAt(await linkLines(c.tx, c.file.id)),
  ).owners
}

async function decideOwner(
  c: Context,
  w: Writer,
  personId: string,
  decision: 'confirmed' | 'set_aside' | 'other_means' | 'cancelled',
  e: {
    action: string
    shareBp: number | null
    basis: string | null
    linkIds: string[]
    reason: string | null
  },
) {
  await c.tx.insert(t.beneficialOwnerDecision).values({
    organisationId: c.subject,
    investorFileId: c.file.id,
    personId,
    decision,
    shareBp: e.shareBp,
    basis: e.basis,
    linkIds: e.linkIds,
    reason: e.reason,
    decidedBy: w.rights.userId,
    decidedAt: w.now,
  })
  await line(c, w, {
    action: e.action,
    after: { personId, decision, shareBp: e.shareBp, basis: e.basis, linkIds: e.linkIds },
    reason: e.reason,
  })
}

/** « Confirmer » a candidate: on the chain the rules give now. */
export function confirmBeneficialOwner(
  db: Database,
  w: Writer,
  fileId: string,
  input: { personId?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const owner = (await ownersNow(c, w)).find((o) => o.personId === input.personId)
    if (!owner || owner.basis === 'other_means') return invalid({ personId: 'not_a_candidate' })
    if (owner.decision !== 'candidate') return invalid({ personId: 'decided' })
    await decideOwner(c, w, owner.personId, 'confirmed', {
      action: 'file.beneficial_owner_confirmed',
      shareBp: owner.shareBp,
      basis: owner.basis,
      linkIds: owner.linkIds,
      reason: null,
    })
    return ok(null)
  })
}

/** « Écarter » a candidate, with a reason. */
export function setAsideBeneficialOwner(
  db: Database,
  w: Writer,
  fileId: string,
  input: { personId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const owner = (await ownersNow(c, w)).find((o) => o.personId === input.personId)
    if (!owner || owner.basis === 'other_means') return invalid({ personId: 'not_a_candidate' })
    if (owner.decision !== 'candidate') return invalid({ personId: 'decided' })
    const reason = reasonRequired(input.reason)
    if (typeof reason === 'object') return invalid(reason)
    await decideOwner(c, w, owner.personId, 'set_aside', {
      action: 'file.beneficial_owner_set_aside',
      shareBp: owner.shareBp,
      basis: owner.basis,
      linkIds: owner.linkIds,
      reason,
    })
    return ok(null)
  })
}

/** « Annuler » the decision in force on a person: a candidate again, or no longer listed. */
export function cancelBeneficialOwner(
  db: Database,
  w: Writer,
  fileId: string,
  input: { personId?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const owner = (await ownersNow(c, w)).find((o) => o.personId === input.personId)
    if (!owner || owner.decision === 'candidate') return invalid({ personId: 'not_decided' })
    const reason = reasonOf(input.reason)
    if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
    await decideOwner(c, w, owner.personId, 'cancelled', {
      action: 'file.beneficial_owner_cancelled',
      shareBp: owner.shareBp,
      basis: owner.basis === 'other_means' ? null : owner.basis,
      linkIds: owner.linkIds,
      reason: reason || null,
    })
    return ok(null)
  })
}

/**
 * « Ajouter un contrôle par d'autres moyens », with a reason: a person of the graph who controls
 * the entity otherwise than by its shares. It rests on no link, and holds until cancelled.
 */
export function addOtherMeansControl(
  db: Database,
  w: Writer,
  fileId: string,
  input: { personId?: unknown; newPerson?: unknown; reason?: unknown },
) {
  return decide(db, w, fileId, async (c) => {
    const reason = reasonRequired(input.reason)
    const fresh = input.newPerson !== undefined && input.newPerson !== null
    if ((input.personId !== undefined && input.personId !== null) === fresh) {
      return invalid({ personId: 'required' })
    }
    let personId: string
    if (fresh) {
      // D3 v210: a new person enters the graph with this control alone, no link.
      const p = input.newPerson as NewPerson
      const firstNames = text(p.firstNames)
      const lastName = text(p.lastName)
      if (!firstNames || !lastName) return invalid({ newPerson: 'name_required' })
      if (typeof reason === 'object') return invalid(reason)
      const [person] = await c.tx
        .insert(t.person)
        .values({ firstNames, lastName })
        .returning({ id: t.person.id })
      if (!person) return invalid({ newPerson: 'name_required' })
      personId = person.id
    } else {
      const known = input.personId
      const decided = await decisionsOf(c.tx, c.subject, w.now)
      if (
        !isUuid(known) ||
        !(c.links.some((l) => l.fromPersonId === known) || decided.has(known))
      ) {
        return invalid({ personId: 'not_in_the_graph' })
      }
      const owner = (await ownersNow(c, w)).find((o) => o.personId === known)
      if (owner?.decision === 'other_means') return invalid({ personId: 'decided' })
      // A candidate by the rules is confirmed as such, not by other means.
      if (owner && owner.basis !== 'legal_representative') {
        return invalid({ personId: 'a_candidate' })
      }
      if (typeof reason === 'object') return invalid(reason)
      personId = known
    }
    await decideOwner(c, w, personId, 'other_means', {
      action: 'file.other_means_control_added',
      shareBp: null,
      basis: null,
      linkIds: [],
      reason,
    })
    return ok(null)
  })
}

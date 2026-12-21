import { and, asc, eq, gt, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { isDay } from '../files/fields'
import { LINK_VALIDATED_ANYWAY, partyNames } from '../files/ownership'
import { isUuid } from '../files/screening'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { statusesOf } from '../ownership/entity-status'
import { nodesOf } from '../ownership/graph'
import { closesCycle, LINK_TYPES, type LinkType, SHARE_TYPES } from '../ownership/rules'
import { staffUsers } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { currentFile, type FileOf, reach } from './entity-file'
import { OWNERSHIP_PROOF, readingsOf } from './entity-ownership-reading'
import {
  CONTROL_MEANS,
  type ControlMeans,
  counts,
  type EntityFlags,
  knownPeople,
  LINK_CLIENT_ADDED,
  LINK_CLIENT_EDITED,
  LINK_CLIENT_REMOVED,
  LINK_DECLARED,
  LINK_DISCARDED,
  LINK_PROPOSAL_CORRECTED,
  LINK_RESTORED,
  LINK_TEAM_CORRECTED,
  type Line,
  lineLink,
  OWNERSHIP_LINES,
  type OwnershipView,
  ownershipView,
  pagesOf,
  refusedBranches,
  setAsideLinks,
  type TeamLink,
} from './entity-ownership-view'
import { linksOwed } from './entity-persons'
import { TEAM_OPEN } from './entity-update'
import {
  LINK_INEXACT,
  type LinkInexact,
  openReportTask,
  REGISTRY_REPORTED,
  type RegistryReport,
  registryReportsOf,
} from './registry-reports'

/**
 * INV-63 « Détention et contrôle », the entity's team's page and gestures (D1 v269 `Detention`,
 * `DetentionAjout`; (suite) v30 `DetentionPropositions`, `DetentionAjoutEtats`, `DetentionRegles`,
 * `MDetentionEtats`; v50 `DetentionLiensEquipe`, `DetentionLiensDeclares`; core granted on #721,
 * 13/12). A member who may fill the file (`file.fill`) validates, corrects or discards what a
 * reading proposed, adds a link by hand, edits, removes or restores the links it added, and
 * corrects a link 1vest refused. What the team validates or adds is `declared`, never
 * `validated`: only compliance's acceptance in BO-42 makes it so. Every gesture writes its line on
 * the file (timeline and outbox rows, one transaction) and restarts the section's review once
 * sent (`ownershipPending`). Its errors are 400 codes the panel shows on submit (v30 point 9);
 * a gesture on a link the team did not add is 409 `not_added_by_team` (v50, #899).
 */

/** A reason or a « Précisions » (as compliance's refusal, `REFUSAL_MAX`). */
export const OWNERSHIP_TEXT_MAX = 2000
/** A function, a name, a legal form, a registration number. */
const SHORT_MAX = 200
/** In review, the team still corrects or removes a link 1vest refused (v50 16 c). */
const IN_REVIEW = ['submitted', 'in_review'] as const

type FileRow = typeof t.investorFile.$inferSelect

const isOpen = (file: { status: string }) => TEAM_OPEN.includes(file.status)
const correctable = (file: { status: string }) =>
  isOpen(file) || (IN_REVIEW as readonly string[]).includes(file.status)

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

async function userNames(db: Database | Tx, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))]
  if (wanted.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** The articles of association's category, a piece of « Identité de l'entité ». */
const ARTICLES = 'articles_of_association'

/** The pieces of the section, and any other of the holder's a link cites, by id. */
async function documentsOf(db: Database | Tx, file: FileRow, cited: string[]) {
  const section = await db
    .select({ id: t.document.id, title: t.document.title, fileName: t.document.fileName })
    .from(t.requirement)
    .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        inArray(t.requirement.kind, [
          'ownership_chart',
          'beneficial_owners_declaration',
          'share_register',
          'dismemberment_deed',
          'voting_rights_clause',
        ]),
        eq(t.document.holderId, file.holderId),
        isNull(t.document.deletedAt),
      ),
    )
  // The documents the team added from the panel (v30 3): pieces of the section too.
  const proofs = await db
    .select({ id: t.document.id, title: t.document.title, fileName: t.document.fileName })
    .from(t.document)
    .where(
      and(
        eq(t.document.investorFileId, file.id),
        eq(t.document.holderId, file.holderId),
        eq(t.document.category, OWNERSHIP_PROOF),
        isNull(t.document.deletedAt),
      ),
    )
    .orderBy(t.document.createdAt)
  section.push(...proofs)
  // The articles filed on this file (« Statuts à jour »): they give the capital's split, and the
  // adviser proves a link by them (D2 v215 `PAR-22-societe-saisie` 1).
  const articles = await db
    .select({ id: t.document.id, title: t.document.title, fileName: t.document.fileName })
    .from(t.document)
    .where(
      and(
        eq(t.document.investorFileId, file.id),
        eq(t.document.holderId, file.holderId),
        eq(t.document.category, ARTICLES),
        isNull(t.document.deletedAt),
      ),
    )
    .orderBy(t.document.createdAt)
  const articleIds = new Set(articles.map((d) => d.id))
  section.push(...articles)
  const others = cited.filter((id) => !section.some((d) => d.id === id))
  const more =
    others.length > 0
      ? await db
          .select({ id: t.document.id, title: t.document.title, fileName: t.document.fileName })
          .from(t.document)
          .where(and(inArray(t.document.id, others), eq(t.document.holderId, file.holderId)))
      : []
  const unique = new Map([...section, ...more].map((d) => [d.id, d]))
  return {
    // What « D'abord, le document qui le prouve » lists: the section's pieces.
    choices: section
      .filter((d, i) => section.findIndex((x) => x.id === d.id) === i)
      .map((d) => ({
        id: d.id,
        title: d.fileName ?? d.title,
        ...(articleIds.has(d.id) ? { kind: ARTICLES } : {}),
      })),
    byId: unique,
  }
}

const iso = (d: Date | null) => d?.toISOString() ?? null

/** The page's read: the graph as the team reads it, what it may do, and what holds the section. */
async function readOf(
  db: Database | Tx,
  rights: Rights,
  file: FileRow,
  view: OwnershipView & object,
  mayFill: boolean,
  now: Date,
) {
  const open = mayFill && isOpen(file)
  const fixing = mayFill && correctable(file)
  const aside = await setAsideLinks(
    db,
    view.subject,
    view.nodes.filter((n) => n.kind === 'organisation').map((n) => n.id),
  )
  const asideNodes = await nodesOf(
    db,
    view.subject,
    aside.map((r) => ({
      fromPersonId: r.fromPersonId,
      fromOrganisationId: r.fromOrganisationId,
      toOrganisationId: r.toOrganisationId as string,
    })),
  )
  const nameOf = new Map([...asideNodes, ...view.nodes].map((n) => [n.id, n.name]))
  // The team's reports on its read links (v50 11 c), the latest by link: « Erreur signalée ».
  const reports = new Map<string, RegistryReport>()
  for (const r of await registryReportsOf(db, file.id)) if (r.link) reports.set(r.link.id, r)
  const statusDocs = [...view.statusDecisions.values()].flatMap((m) =>
    [...m.values()].flatMap((d) =>
      d.kind === 'confirmed' && d.source?.kind === 'document' ? [d.source.documentId] : [],
    ),
  )
  // A link 1vest removed after a report: where it was read and who declared it (v62 21 b).
  const removedIds = [...reports.values()].flatMap((r) =>
    r.linkOutcome?.removed ? [r.linkOutcome.linkId] : [],
  )
  const removedRows = removedIds.length
    ? await db
        .select({
          id: t.relationship.id,
          sourceDocumentId: t.relationship.sourceDocumentId,
          sourcePage: t.relationship.sourcePage,
          declaredBy: t.relationship.declaredBy,
          declaredAt: t.relationship.declaredAt,
        })
        .from(t.relationship)
        .where(inArray(t.relationship.id, removedIds))
    : []
  const docs = await documentsOf(db, file, [
    ...[...view.links, ...aside, ...removedRows].flatMap((l) =>
      l.sourceDocumentId ? [l.sourceDocumentId] : [],
    ),
    ...[...reports.values()].flatMap((r) =>
      r.linkOutcome?.documentId ? [r.linkOutcome.documentId] : [],
    ),
    ...statusDocs,
  ])
  const pages = await pagesOf(db, view)
  const names = await userNames(db, [
    ...view.links.flatMap((l) => [l.declaredBy]),
    ...removedRows.map((l) => l.declaredBy),
    ...view.lines.map((l) => l.by),
  ])
  const person = (id: string | null) =>
    id ? { id, name: names.get(id) ?? null, you: id === rights.userId } : null
  const linesOf = (id: string) => view.lines.filter((l) => lineLink(l) === id)
  const lastOf = (id: string, action: string) =>
    linesOf(id)
      .filter((l) => l.action === action)
      .at(-1)
  const source = (documentId: string | null, page: number | null) => {
    const doc = documentId ? docs.byId.get(documentId) : undefined
    return doc ? { documentId: doc.id, title: doc.fileName ?? doc.title, page } : null
  }
  const told = (r: Record<string, unknown> | null) => ({
    type: typeof r?.type === 'string' ? r.type : null,
    percentBp: typeof r?.percentBp === 'number' ? r.percentBp : null,
  })
  // « Validé par 1vest » after the team's discard (D1 (suite) v62 1): compliance's reason, then
  // the team's own discard, read on the link.
  const anyway = new Map<string, { at: Date; reason: string | null }>()
  for (const l of await db
    .select({
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, LINK_VALIDATED_ANYWAY),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))) {
    const id = typeof l.after?.linkId === 'string' ? l.after.linkId : null
    if (id) anyway.set(id, { at: l.at, reason: l.reason })
  }
  // 1vest's removal of a reported link: its reason and the link's ends (D1 (suite) v62 21 b).
  const removals = new Map<string, { reason: string | null; to: string | null }>()
  for (const l of await db
    .select({ after: t.timelineEvent.after, reason: t.timelineEvent.reason })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, 'file.link_removed'),
        sql`${t.timelineEvent.after} ? 'reportId'`,
      ),
    )) {
    const id = typeof l.after?.reportId === 'string' ? l.after.reportId : null
    if (id) {
      removals.set(id, {
        reason: l.reason,
        to: typeof l.after?.to === 'string' ? l.after.to : null,
      })
    }
  }
  // The ends of a removed link may have left the graph with it.
  const gone = await partyNames(db, [
    ...[...reports.values()].flatMap((r) =>
      r.linkOutcome?.removed ? [r.linkOutcome.before.from] : [],
    ),
    ...[...removals.values()].map((r) => r.to),
  ])
  const partyName = (id: string | null) => (id ? (nameOf.get(id) ?? gone.get(id) ?? null) : null)
  const docTitle = (id: string | null) => {
    const doc = id ? docs.byId.get(id) : undefined
    return doc ? (doc.fileName ?? doc.title) : null
  }
  /**
   * 1vest's answer to the team's report on a read link (D1 (suite) v62 3): corrected (the
   * fields retained, on which piece), kept (the answer in full), or a piece asked meanwhile. A
   * removed link leaves the graph: it is told in `removedByOnevest`.
   */
  const answerOf = (id: string) => {
    const r = reports.get(id)
    if (!r) return null
    const reportedAt = r.at.toISOString()
    if (r.state === 'open') {
      return r.request && r.request.status !== 'cancelled'
        ? {
            kind: 'piece_requested' as const,
            at: r.request.at.toISOString(),
            reportedAt,
            inexact: r.link?.inexact ?? [],
            requestId: r.request.id,
            subject: r.request.subject,
            requirementKind: r.request.requirementKind,
            itemId: r.request.itemId,
            given: r.request.given,
          }
        : null
    }
    const at = r.closed?.at.toISOString() ?? reportedAt
    if (r.state === 'retained') {
      return {
        kind: 'kept' as const,
        at,
        reportedAt,
        answer: r.answer,
        // « Accepté tel quel par 1vest » (D3 v238): the team's declaration decided with it.
        accepted: r.accepted,
        text: r.text,
        inexact: r.link?.inexact ?? [],
        documentTitle: r.document?.title ?? null,
      }
    }
    const o = r.linkOutcome
    if (!o || o.removed || !o.after) return null
    const fields = [
      ...(o.after.from !== o.before.from ? ['from' as const] : []),
      ...(o.after.type !== o.before.type ? ['type' as const] : []),
      ...(o.after.percentBp !== o.before.percentBp ? ['percent' as const] : []),
    ]
    return {
      kind: 'corrected' as const,
      at,
      reportedAt,
      // « Corrigé et accepté par 1vest » (D3 v238): the team's declaration decided with it.
      accepted: o.declared === true,
      fields,
      after: { ...o.after, fromName: o.after.from ? (nameOf.get(o.after.from) ?? null) : null },
      documentTitle: docTitle(o.documentId),
    }
  }
  const links = view.links.map((l) => {
    const corrected = lastOf(l.id, OWNERSHIP_LINES.proposalCorrected)
    const fixed = lastOf(l.id, OWNERSHIP_LINES.corrected)
    const added = lastOf(l.id, OWNERSHIP_LINES.added)
    return {
      id: l.id,
      from: (l.fromPersonId ?? l.fromOrganisationId) as string,
      to: l.toOrganisationId,
      type: l.type,
      percentBp: l.percentBp,
      origin: l.origin,
      state: l.state,
      startsOn: l.startsOn,
      source: source(
        l.sourceDocumentId,
        l.origin === 'read' ? (pages.get(l.id) ?? l.sourcePage) : l.sourcePage,
      ),
      office: l.office,
      function: l.function,
      control: l.control,
      // « Repris du registre le … », « Lu sur l'organigramme le … », « Ajouté par vous le … ».
      registeredAt: l.origin === 'register' ? iso(view.registeredAt ?? l.createdAt) : null,
      readAt: l.origin === 'read' ? l.createdAt.toISOString() : null,
      addedAt: l.origin === 'added' ? (added?.at.toISOString() ?? l.createdAt.toISOString()) : null,
      declared: l.declaredAt
        ? {
            by: person(l.declaredBy),
            at: l.declaredAt.toISOString(),
            modifiedAt: iso(l.modifiedAt),
          }
        : null,
      validatedAt: l.state === 'validated' ? iso(l.validatedAt) : null,
      refused:
        l.state === 'to_correct' && l.refusedAt
          ? { at: l.refusedAt.toISOString(), reason: l.refusedReason ?? '' }
          : null,
      // « Corrigé par vous » (v30 4): what the reading proposed.
      corrected: corrected
        ? { ...told(corrected.before), by: person(corrected.by), at: corrected.at.toISOString() }
        : null,
      // « Corrigé par vous le …, après le refus du … » (v50 16 c).
      correctedAfterRefusal:
        fixed && l.state !== 'to_correct'
          ? {
              by: person(fixed.by),
              at: fixed.at.toISOString(),
              refusedAt:
                typeof fixed.before?.refusedAt === 'string' ? fixed.before.refusedAt : null,
            }
          : null,
      // « Signalée par vous le … ; le lien compte tel quel jusqu'à la réponse de 1vest » (v50 11 c);
      // 1vest's answer is `answer` (D1 (suite) v62 3).
      reported:
        reports.get(l.id)?.state === 'open'
          ? {
              at: (reports.get(l.id) as RegistryReport).at.toISOString(),
              by: person((reports.get(l.id) as RegistryReport).by.id),
              // « avec l'acte de cession » (v50 11 d', v62 19 c): the piece joined to the report.
              documentTitle: (reports.get(l.id) as RegistryReport).document?.title ?? null,
            }
          : null,
      answer: answerOf(l.id),
      validatedAnyway:
        l.state === 'validated' && anyway.has(l.id)
          ? (() => {
              const v = anyway.get(l.id) as { at: Date; reason: string | null }
              const d = linesOf(l.id)
                .filter((x) => x.action === OWNERSHIP_LINES.discarded && x.at <= v.at)
                .at(-1)
              return {
                at: v.at.toISOString(),
                reason: v.reason,
                discardedBy: d ? person(d.by) : null,
                discardedAt: d?.at.toISOString() ?? null,
                discardReason: d?.reason ?? null,
              }
            })()
          : null,
      can: {
        // A read link 1vest validated, or one the team declared (D3 v238), while none of its
        // reports is open.
        report:
          open &&
          l.origin === 'read' &&
          (l.state === 'validated' || l.state === 'declared') &&
          reports.get(l.id)?.state !== 'open',
        validate: open && l.state === 'proposed' && validateRefusal({ view }, l) === null,
        correct: open && l.state === 'proposed',
        discard: open && l.state === 'proposed',
        edit: open && l.origin === 'added' && l.state === 'declared',
        remove:
          l.origin === 'added' &&
          ((open && l.state === 'declared') || (fixing && l.state === 'to_correct')),
        correctRefused: fixing && l.state === 'to_correct',
      },
    }
  })
  const asideOf = (r: (typeof aside)[number]) => {
    const discard = r.proposedBy === 'reading'
    const line = linesOf(r.id)
      .filter((l) => l.action === (discard ? OWNERSHIP_LINES.discarded : OWNERSHIP_LINES.removed))
      .at(-1)
    const added = lastOf(r.id, OWNERSHIP_LINES.added)
    const from = (r.fromPersonId ?? r.fromOrganisationId) as string
    return {
      id: r.id,
      from,
      to: r.toOrganisationId as string,
      fromName: nameOf.get(from) ?? null,
      toName: nameOf.get(r.toOrganisationId as string) ?? null,
      type: r.type,
      percentBp: r.percentageBp,
      origin: discard ? ('read' as const) : ('added' as const),
      source: source(
        r.sourceDocumentId,
        discard ? (pages.get(r.id) ?? r.sourcePage) : r.sourcePage,
      ),
      readAt: discard ? r.createdAt.toISOString() : null,
      addedAt: discard ? null : (added?.at.toISOString() ?? r.createdAt.toISOString()),
      // « Ajouté par … le …, retiré par … le … » (v50 11 b).
      addedBy: discard ? null : person(added?.by ?? null),
      by: person(line?.by ?? null),
      at: iso(r.removedAt),
      reason: line?.reason ?? null,
      can: { restore: open },
    }
  }
  const pending = await linksOwed(db, file.holderId, now)
  // « Sans lien dans le graphe » (v30 18): the entity's people no link of the graph names.
  const inGraph = new Set(view.nodes.map((n) => n.id))
  const loose = (await knownPeople(db, file.holderId, view, now)).filter((p) => !inGraph.has(p.id))
  // The member of this entity's team a person is, if any, as `file.team` reads it (a current
  // grant on the entity or its group, a viewer left out): the page says the role (v30 18). A user
  // of another entity tied to the same person is no one here.
  const [entity] = await db
    .select({ groupId: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  const scopes = [eq(t.accessGrant.holderId, file.holderId)]
  if (entity?.groupId) scopes.push(eq(t.accessGrant.clientGroupId, entity.groupId))
  const members =
    loose.length > 0
      ? await db
          .selectDistinct({ id: t.appUser.id, personId: t.appUser.personId })
          .from(t.appUser)
          .innerJoin(t.accessGrant, eq(t.accessGrant.userId, t.appUser.id))
          .where(
            and(
              inArray(
                t.appUser.personId,
                loose.map((p) => p.id),
              ),
              or(...scopes),
              ne(t.accessGrant.role, 'viewer'),
              isNull(t.accessGrant.revokedAt),
              lte(t.accessGrant.startsAt, now),
              or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
              isNull(t.appUser.disabledAt),
            ),
          )
          .orderBy(asc(t.appUser.id))
      : []
  const unlinked = loose.map((p) => ({
    id: p.id,
    name: `${p.firstNames} ${p.lastName}`.trim(),
    userId: members.find((m) => m.personId === p.id)?.id ?? null,
  }))
  const toCorrect = links.filter((l) => l.state === 'to_correct')
  return {
    subject: view.subject,
    nodes: view.nodes.map((n) => ({
      ...n,
      flags: n.kind === 'organisation' ? (view.flags.get(n.id) ?? null) : null,
      // Each status the team declared, and 1vest's word on it (D1 (suite) v62 2).
      statuses:
        n.kind === 'organisation'
          ? statusesOf(view.flags.get(n.id)).map((status) => {
              const d = view.statusDecisions.get(n.id)?.get(status)
              return {
                status,
                decision: !d
                  ? null
                  : d.kind === 'confirmed'
                    ? {
                        kind: d.kind,
                        at: d.at.toISOString(),
                        reason: null,
                        source:
                          d.source?.kind === 'document'
                            ? { kind: 'document' as const, title: docTitle(d.source.documentId) }
                            : d.source,
                      }
                    : { kind: d.kind, at: d.at.toISOString(), reason: d.reason, source: null },
              }
            })
          : [],
    })),
    // « Liens retirés » by 1vest after the team's report (D1 (suite) v62 21 b), without
    // « Rétablir »: only a link the team removed itself has it.
    removedByOnevest: [...reports.values()]
      .filter((r) => r.linkOutcome?.removed && r.state === 'corrected')
      .map((r) => {
        const o = r.linkOutcome as NonNullable<RegistryReport['linkOutcome']>
        const row = removedRows.find((l) => l.id === o.linkId)
        return {
          linkId: o.linkId,
          source: row ? source(row.sourceDocumentId, row.sourcePage) : null,
          declaredBy: person(row?.declaredBy ?? null),
          declaredAt: row?.declaredAt?.toISOString() ?? null,
          ...o.before,
          fromName: partyName(o.before.from),
          to: removals.get(r.id)?.to ?? null,
          toName: partyName(removals.get(r.id)?.to ?? null),
          at: r.closed?.at.toISOString() ?? null,
          reportedAt: r.at.toISOString(),
          reason: removals.get(r.id)?.reason ?? null,
        }
      }),
    links,
    discarded: aside.filter((r) => r.proposedBy === 'reading').map(asideOf),
    removed: aside.filter((r) => r.proposedBy === 'client').map(asideOf),
    candidates: view.candidates.map((c) => ({
      personId: c.personId,
      name: nameOf.get(c.personId) ?? null,
      shareBp: c.shareBp,
      capitalBp: c.capitalBp,
      votesBp: c.votesBp,
      basis: c.basis,
      paths: c.paths,
      linkIds: c.linkIds,
      toValidate: c.toValidate,
    })),
    incomplete: view.incomplete.map((i) => ({ ...i, name: nameOf.get(i.organisationId) ?? null })),
    // The incomplete branches owed because 1vest did not retain a status (D1 (suite) v62 20 c):
    // the team adds who holds them in review too.
    refusedBranches: refusedBranches(view),
    // What the bar names, in the graph's order (v30 6, 12; v50 16 c).
    proposals: links.filter((l) => l.state === 'proposed').map((l) => l.id),
    toCorrect: toCorrect.map((l) => l.id),
    linksOwed: pending,
    declared: links.filter((l) => l.state === 'declared' || l.state === 'validated').length,
    unlinked,
    documents: docs.choices,
    canFill: mayFill,
    open,
    // Each chart's or table's latest reading, on its piece's line (v30 2).
    readings: await readingsOf(db, file.id),
    // The answers this member has seen: the one-time banners leave them out (D1 (suite) v62).
    seen: (
      await db
        .select({ key: t.ownershipAnswerSeen.answerKey })
        .from(t.ownershipAnswerSeen)
        .where(
          and(
            eq(t.ownershipAnswerSeen.userId, rights.userId),
            eq(t.ownershipAnswerSeen.investorFileId, file.id),
          ),
        )
    ).map((r) => r.key),
  }
}

export type EntityOwnership = Awaited<ReturnType<typeof readOf>>

/** The subscription's entity, its current file, and whether the reader may fill it. */
async function place(db: Database, rights: Rights, of: FileOf) {
  const reached = await reach(db, rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  const [holder] = await db
    .select({ type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (holder?.type !== 'legal_entity') return notFound()
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const mayFill = (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: file.id }))
    .allowed
  return ok({ holderId, file, mayFill })
}

/** `GET …/entity-file/ownership`: a member of the entity or its order's outside adviser reads. */
export async function getEntityOwnership(
  db: Database,
  rights: Rights,
  of: FileOf,
  now = new Date(),
): Promise<Outcome<EntityOwnership>> {
  const placed = await place(db, rights, of)
  if (!placed.ok) return placed
  const { file, mayFill } = placed.value
  const [row] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, file.id))
  if (!row) return notFound()
  const view = await ownershipView(db, row, now)
  if (!view) return notFound()
  return ok(await readOf(db, rights, row, view, mayFill, now))
}

type Context = { tx: Tx; file: FileRow; view: OwnershipView & object }

/**
 * An answer of 1vest's banner: its kind, the link, the answer's moment (D1 (suite) v62 19 a,
 * 21 a, 21 b), as the page keys it.
 */
const SEEN_KEY = /^(anyway|answer|removed):[0-9a-f-]{36}:[0-9TZ:.-]{0,30}$/
/** The answers one call marks: one box opened holds a few. */
export const SEEN_MAX = 20
/** The marks one member keeps on one file: far more answers than a file ever gets. */
export const SEEN_KEPT_MAX = 500

/**
 * `POST …/entity-file/ownership/seen` `{ keys }`: the one-time banners this member has seen, or
 * whose link's box they opened. Any reader of the section marks their own; nothing of the file
 * changes, so no timeline row, no outbox row (core on #1234). Marked twice is marked.
 */
export async function markOwnershipSeen(
  db: Database,
  rights: Rights,
  of: FileOf,
  input: { keys?: unknown },
): Promise<Outcome<{ seen: string[] }>> {
  const placed = await place(db, rights, of)
  if (!placed.ok) return placed
  const keys = Array.isArray(input.keys) ? input.keys : null
  if (!keys || keys.length === 0) return invalid({ keys: 'required' })
  if (keys.length > SEEN_MAX) return invalid({ keys: 'too_many' })
  if (!keys.every((k): k is string => typeof k === 'string' && SEEN_KEY.test(k)))
    return invalid({ keys: 'invalid' })
  const fileId = placed.value.file.id
  const mine = and(
    eq(t.ownershipAnswerSeen.userId, rights.userId),
    eq(t.ownershipAnswerSeen.investorFileId, fileId),
  )
  const [kept] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.ownershipAnswerSeen)
    .where(mine)
  if ((kept?.n ?? 0) + keys.length > SEEN_KEPT_MAX) return invalid({ keys: 'too_many' })
  await db
    .insert(t.ownershipAnswerSeen)
    .values(
      [...new Set(keys)].map((answerKey) => ({
        userId: rights.userId,
        investorFileId: fileId,
        answerKey,
      })),
    )
    .onConflictDoNothing()
  const rows = await db
    .select({ key: t.ownershipAnswerSeen.answerKey })
    .from(t.ownershipAnswerSeen)
    .where(
      and(
        eq(t.ownershipAnswerSeen.userId, rights.userId),
        eq(t.ownershipAnswerSeen.investorFileId, fileId),
      ),
    )
  return ok({ seen: rows.map((r) => r.key) })
}

/** One gesture: a member who may fill, the file locked, its status; then the page's read. */
async function gesture(
  db: Database,
  w: Writer,
  of: FileOf,
  write: (c: Context) => Promise<Outcome<null>>,
): Promise<Outcome<EntityOwnership>> {
  const placed = await place(db, w.rights, of)
  if (!placed.ok) return placed
  if (!placed.value.mayFill) return forbidden()
  const written = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, placed.value.file.id))
      .for('update')
    if (file?.isCurrent !== 'yes') return notFound()
    if (!correctable(file)) return wrongStatus(file.status)
    const view = await ownershipView(tx, file, w.now)
    if (!view) return notFound()
    return write({ tx, file, view })
  })
  if (!written.ok) return written
  return getEntityOwnership(db, w.rights, of, w.now)
}

async function line(
  c: Context,
  w: Writer,
  e: {
    action: string
    before?: Record<string, unknown> | null
    after?: Record<string, unknown> | null
    reason?: string | null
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
  })
}

const snapshot = (l: TeamLink) => ({
  linkId: l.id,
  from: l.fromPersonId ?? l.fromOrganisationId,
  to: l.toOrganisationId,
  type: l.type,
  percentBp: l.percentBp,
  status: l.state,
  startsOn: l.startsOn,
  sourceDocumentId: l.sourceDocumentId,
  sourcePage: l.sourcePage,
  ...(l.function ? { function: l.function } : {}),
  ...(l.control ? { means: l.control.means, detail: l.control.detail } : {}),
})

const text = (v: unknown, max = SHORT_MAX) =>
  typeof v === 'string' && v.trim() ? (v.trim().length <= max ? v.trim() : false) : null

/** A link as the panel sends it (v30 points 8 to 10, v50 11 a and 16 c). */
type LinkInput = {
  kind?: unknown
  firstNames?: unknown
  lastName?: unknown
  legalName?: unknown
  legalForm?: unknown
  country?: unknown
  registrationNumber?: unknown
  listed?: unknown
  regulated?: unknown
  public?: unknown
  to?: unknown
  type?: unknown
  percentBp?: unknown
  startsOn?: unknown
  function?: unknown
  means?: unknown
  detail?: unknown
  sourceDocumentId?: unknown
  sourcePage?: unknown
}

type Parsed = {
  from:
    | { kind: 'person'; firstNames: string; lastName: string }
    | {
        kind: 'organisation'
        legalName: string
        legalForm: string | null
        country: string | null
        registrationNumber: string | null
        flags: EntityFlags
      }
  to: string
  type: LinkType
  percentBp: number | null
  startsOn: string | null
  function: string | null
  control: { means: ControlMeans; detail: string } | null
  sourceDocumentId: string | null
  sourcePage: number | null
}

const COUNTRY = /^[A-Z]{2}$/

/** The panel's fields checked, all at once: the first at fault takes the focus (v30 9). */
async function parse(
  c: Context,
  input: LinkInput,
): Promise<{ ok: true; value: Parsed } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {}
  const type = LINK_TYPES.find((x) => x === input.type) as LinkType | undefined
  if (!type) errors.type = 'required'
  const kind =
    input.kind === 'organisation' ? 'organisation' : input.kind === 'person' ? 'person' : null
  if (!kind) errors.kind = 'required'
  let from: Parsed['from'] | null = null
  if (kind === 'person') {
    const firstNames = text(input.firstNames)
    const lastName = text(input.lastName)
    if (!firstNames) errors.firstNames = firstNames === false ? 'too_long' : 'required'
    if (!lastName) errors.lastName = lastName === false ? 'too_long' : 'required'
    if (firstNames && lastName) from = { kind, firstNames, lastName }
  } else if (kind === 'organisation') {
    if (type === 'legal_representative' || type === 'controls') errors.kind = 'not_a_person'
    const legalName = text(input.legalName)
    const legalForm = text(input.legalForm)
    const registrationNumber = text(input.registrationNumber)
    const country =
      typeof input.country === 'string' && input.country.trim()
        ? input.country.trim().toUpperCase()
        : null
    if (!legalName) errors.legalName = legalName === false ? 'too_long' : 'required'
    if (legalForm === false) errors.legalForm = 'too_long'
    if (registrationNumber === false) errors.registrationNumber = 'too_long'
    if (country !== null && !COUNTRY.test(country)) errors.country = 'invalid'
    if (legalName && legalForm !== false && registrationNumber !== false) {
      from = {
        kind,
        legalName,
        legalForm: legalForm || null,
        country,
        registrationNumber: registrationNumber || null,
        flags: {
          listed: input.listed === true,
          regulated: input.regulated === true,
          public: input.public === true,
        },
      }
    }
  }
  const organisations = new Set(
    c.view.nodes.filter((n) => n.kind === 'organisation').map((n) => n.id),
  )
  if (!isUuid(input.to) || !organisations.has(input.to)) errors.to = 'not_in_the_graph'
  // A legal representative represents the subscriber (« Entité représentée », its powers).
  else if (type === 'legal_representative' && input.to !== c.view.subject) {
    errors.to = 'not_the_subscriber'
  }
  let percentBp: number | null = null
  if (type && (SHARE_TYPES as readonly string[]).includes(type)) {
    const v = input.percentBp
    if (v === undefined || v === null || v === '') errors.percentBp = 'required'
    else if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0 || v > 10_000) {
      errors.percentBp = 'out_of_range'
    } else percentBp = v
  } else if (input.percentBp !== undefined && input.percentBp !== null) {
    errors.percentBp = 'not_for_type'
  }
  let startsOn: string | null = null
  if (input.startsOn !== undefined && input.startsOn !== null && input.startsOn !== '') {
    if (typeof input.startsOn !== 'string' || !isDay(input.startsOn)) errors.startsOn = 'invalid'
    else startsOn = input.startsOn
  }
  let fn: string | null = null
  if (type === 'legal_representative') {
    const v = text(input.function)
    if (!v) errors.function = v === false ? 'too_long' : 'required'
    else fn = v
  }
  let control: Parsed['control'] = null
  if (type === 'controls') {
    const means = CONTROL_MEANS.find((m) => m === input.means)
    const detail = text(input.detail, OWNERSHIP_TEXT_MAX)
    if (!means) errors.means = 'required'
    if (!detail) errors.detail = detail === false ? 'too_long' : 'required'
    if (means && detail) control = { means, detail }
  }
  let sourceDocumentId: string | null = null
  if (
    input.sourceDocumentId !== undefined &&
    input.sourceDocumentId !== null &&
    input.sourceDocumentId !== ''
  ) {
    const [doc] = isUuid(input.sourceDocumentId)
      ? await c.tx
          .select({ id: t.document.id })
          .from(t.document)
          .where(
            and(
              eq(t.document.id, input.sourceDocumentId),
              eq(t.document.holderId, c.file.holderId),
              isNull(t.document.deletedAt),
            ),
          )
      : []
    if (!doc) errors.sourceDocumentId = 'not_the_holders'
    else sourceDocumentId = doc.id
  }
  let sourcePage: number | null = null
  if (input.sourcePage !== undefined && input.sourcePage !== null && input.sourcePage !== '') {
    const v = input.sourcePage
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10_000) {
      errors.sourcePage = 'invalid'
    } else sourcePage = v
  }
  if (Object.keys(errors).length > 0 || !type || !from) return { ok: false, errors }
  return {
    ok: true,
    value: {
      from,
      to: input.to as string,
      type,
      percentBp,
      startsOn,
      function: fn,
      control,
      sourceDocumentId,
      sourcePage,
    },
  }
}

/**
 * The person or entity the panel names: one already of the graph or of « Personnes », by name
 * (a beneficial owner the team added there gets her link here, `linksOwed`), else a new one.
 */
async function resolveFrom(c: Context, w: Writer, p: Parsed) {
  if (p.from.kind === 'person') {
    const wanted = norm(`${p.from.firstNames} ${p.from.lastName}`)
    const known = (await knownPeople(c.tx, c.file.holderId, c.view, w.now)).find(
      (k) => norm(`${k.firstNames} ${k.lastName}`) === wanted,
    )
    if (known) return { personId: known.id, organisationId: null, created: null }
    const [person] = await c.tx
      .insert(t.person)
      .values({ firstNames: p.from.firstNames, lastName: p.from.lastName })
      .returning({ id: t.person.id })
    return { personId: person?.id as string, organisationId: null, created: 'person' as const }
  }
  const wanted = norm(p.from.legalName)
  const known = c.view.nodes.find((n) => n.kind === 'organisation' && norm(n.name) === wanted)
  if (known) {
    if (known.id === c.view.subject) return null
    return { personId: null, organisationId: known.id, created: null }
  }
  // An entity the team declared on this file and removed since comes back as itself, with the
  // statuses 1vest decided on it (D1 (suite) v62 20 d): never a new one that escapes them.
  const earlier = [...c.view.flags.keys()].filter((id) => !c.view.nodes.some((n) => n.id === id))
  const again = earlier.length
    ? (
        await c.tx
          .select({ id: t.organisation.id, name: t.organisation.legalName })
          .from(t.organisation)
          .where(inArray(t.organisation.id, earlier))
      ).find((o) => norm(o.name) === wanted)
    : undefined
  if (again) return { personId: null, organisationId: again.id, created: null }
  const [org] = await c.tx
    .insert(t.organisation)
    .values({
      kind: 'legal_entity',
      legalName: p.from.legalName,
      legalForm: p.from.legalForm,
      jurisdiction: p.from.country,
      registrationNumber: p.from.registrationNumber,
    })
    .returning({ id: t.organisation.id })
  return { personId: null, organisationId: org?.id as string, created: 'organisation' as const }
}

/**
 * The families of shares that cannot pass 100 % of one entity (as BO-42's `overTotal`), here over
 * the links the team declared, 1vest holds and a reading proposed (« liens validés et proposés
 * compris », v30 9).
 */
const FAMILIES: readonly (readonly LinkType[])[] = [
  ['owns_capital', 'bare_ownership'],
  ['owns_capital', 'usufruct'],
  ['owns_voting_rights'],
]
const reckoned = (l: TeamLink) => counts(l) || l.state === 'proposed'
function overTotal(
  c: Pick<Context, 'view'>,
  to: string,
  type: LinkType,
  percent: number | null,
  except: string | null,
) {
  if (percent === null) return false
  return FAMILIES.some(
    (family) =>
      family.includes(type) &&
      c.view.links
        .filter(
          (l) =>
            l.id !== except && reckoned(l) && l.toOrganisationId === to && family.includes(l.type),
        )
        .reduce((sum, l) => sum + (l.percentBp ?? 0), percent) > 10_000,
  )
}

/** The graph's checks once the ends are known: a loop, a link already there, above 100 %. */
function graphRefusal(
  c: Pick<Context, 'view'>,
  from: { personId: string | null; organisationId: string | null },
  p: Pick<Parsed, 'to' | 'type' | 'percentBp'>,
  except: string | null,
  total = true,
) {
  if (
    from.organisationId &&
    closesCycle(
      c.view.links.map((l) => ({ ...l, status: 'validated' as const })),
      from.organisationId,
      p.to,
    )
  ) {
    return invalid({ to: 'cycle' })
  }
  const end = from.personId ?? from.organisationId
  if (
    c.view.links.some(
      (l) =>
        l.id !== except &&
        l.type === p.type &&
        l.toOrganisationId === p.to &&
        (l.fromPersonId ?? l.fromOrganisationId) === end,
    )
  ) {
    return invalid({ link: 'exists' })
  }
  if (total && overTotal(c, p.to, p.type, p.percentBp, except)) {
    return invalid({ percentBp: 'over_total' })
  }
  return null
}

const findLink = (c: Context, id: string) => c.view.links.find((l) => l.id === id)

/**
 * What a line keeps of the panel beside the link: a function, a control, an entity's flags. The
 * flags are the team's word on an entity it added (v30 point 8): set when this line creates it, or
 * when the line changes the link that holds it (`ownFlags`), never on an entity read from a
 * document or placed by 1vest, nor by a new link from one the team added before.
 */
const extras = (
  p: Parsed,
  from: { created: string | null; organisationId: string | null },
  ownFlags = false,
) => ({
  ...(p.function ? { function: p.function } : {}),
  ...(p.control ? { means: p.control.means, detail: p.control.detail } : {}),
  ...(p.from.kind === 'organisation' &&
  from.organisationId &&
  (from.created === 'organisation' || ownFlags)
    ? { flags: p.from.flags, created: 'organisation' }
    : from.created
      ? { created: from.created }
      : {}),
})

/** The row's fields a panel sets. */
const columns = (p: Parsed, from: { personId: string | null; organisationId: string | null }) => ({
  fromPersonId: from.personId,
  fromOrganisationId: from.organisationId,
  toOrganisationId: p.to,
  type: p.type,
  percentageBp: p.percentBp,
  startsOn: p.startsOn,
  sourceDocumentId: p.sourceDocumentId,
  sourcePage: p.sourcePage,
})

/** `POST …/entity-file/ownership/links`: « Ajouter au graphe », a link declared by the team. */
export function addOwnershipLink(db: Database, w: Writer, of: FileOf, input: LinkInput) {
  return gesture(db, w, of, async (c) => {
    // In review, only who holds an entity whose status 1vest did not retain (D1 (suite) v62
    // 20 c): its branch is incomplete, as a refused link is the team's to correct.
    const refusedBranch = refusedBranches(c.view).includes(input.to as string)
    if (!isOpen(c.file) && !refusedBranch) return wrongStatus(c.file.status)
    const parsed = await parse(c, input)
    if (!parsed.ok) return invalid(parsed.errors)
    const p = parsed.value
    const from = await resolveFrom(c, w, p)
    if (!from) return invalid({ to: 'cycle' })
    if (from.organisationId && p.from.kind === 'organisation') {
      const decided = c.view.statusDecisions.get(from.organisationId)
      if (statusesOf(p.from.flags).some((s) => decided?.get(s)?.kind === 'not_retained')) {
        return statusNotRetained()
      }
    }
    const refused = graphRefusal(c, from, p, null)
    if (refused) return refused
    const [added] = await c.tx
      .insert(t.relationship)
      .values({
        ...columns(p, from),
        status: 'declared',
        proposedBy: 'client',
        declaredBy: w.rights.userId,
        declaredAt: w.now,
        createdAt: w.now,
      })
      .returning({ id: t.relationship.id })
    await line(c, w, {
      action: LINK_CLIENT_ADDED,
      after: {
        linkId: added?.id,
        from: from.personId ?? from.organisationId,
        to: p.to,
        type: p.type,
        percentBp: p.percentBp,
        status: 'declared',
        startsOn: p.startsOn,
        sourceDocumentId: p.sourceDocumentId,
        sourcePage: p.sourcePage,
        ...extras(p, from),
      },
    })
    return ok(null)
  })
}

export const OWNERSHIP_ACTIONS = [
  'validate',
  'correct',
  'discard',
  'restore',
  'edit',
  'remove',
  'correct_refused',
] as const
type Action = (typeof OWNERSHIP_ACTIONS)[number]

/**
 * `POST …/entity-file/ownership/links/{linkId}/{action}`: « Valider », « Corriger » or « Écarter »
 * a proposal; « Rétablir » one discarded or a link removed; « Modifier » or « Retirer » a link the
 * team added; « Déclarer le lien corrigé » after 1vest's refusal, which tells the refuser.
 */
export function actOnOwnershipLink(
  db: Database,
  w: Writer,
  of: FileOf,
  linkId: string,
  action: string,
  input: LinkInput & { reason?: unknown },
) {
  if (!(OWNERSHIP_ACTIONS as readonly string[]).includes(action)) return Promise.resolve(notFound())
  const act = action as Action
  return gesture(db, w, of, async (c) => {
    if (act === 'restore') return restore(c, w, linkId)
    const link = findLink(c, linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    // A refused link is corrected or removed in review too (v50 16 c); the rest, the team's file.
    const refusedGesture =
      act === 'correct_refused' || (act === 'remove' && link.state === 'to_correct')
    if (!refusedGesture && !isOpen(c.file)) return wrongStatus(c.file.status)
    switch (act) {
      case 'validate':
      case 'correct':
      case 'discard':
        // A link 1vest validated is no longer the team's to discard: the gesture left is the
        // report (D1 (suite) v62 1; #1234, core's refusals).
        if (act === 'discard' && link.state === 'validated') return validatedByOnevest()
        if (link.state !== 'proposed') return invalid({ linkId: 'not_proposed' })
        if (act === 'validate') return validate(c, w, link)
        if (act === 'discard') return discard(c, w, link, input.reason)
        return correct(c, w, link, input, 'proposal')
      case 'edit':
        if (link.origin !== 'added') return notAddedByTeam()
        if (link.state !== 'declared') return invalid({ linkId: 'not_declared' })
        return correct(c, w, link, input, 'edit')
      case 'remove':
        if (link.origin !== 'added') return notAddedByTeam()
        if (link.state !== 'declared' && link.state !== 'to_correct') {
          return invalid({ linkId: 'not_declared' })
        }
        return remove(c, w, link)
      case 'correct_refused':
        if (link.state !== 'to_correct') return invalid({ linkId: 'not_to_correct' })
        return correct(c, w, link, input, 'refusal')
    }
  })
}

/**
 * `POST …/entity-file/ownership/links/{linkId}/report` (« Signaler une erreur sur ce lien », v50
 * 11 c; D3 v232 2): a read link 1vest validated or the team declared (D3 v238), reported
 * with what is inexact, what is exact (required) and an optional piece with its page. The link counts as it is
 * until compliance answers in BO-42 block 1; the report is a report of the file as INV-62's (the
 * same timeline row, task and gestures), naming the link.
 */
export function reportOwnershipLink(
  db: Database,
  w: Writer,
  of: FileOf,
  linkId: string,
  input: { inexact?: unknown; text?: unknown; documentId?: unknown; page?: unknown },
) {
  return gesture(db, w, of, async (c) => {
    if (!isOpen(c.file)) return wrongStatus(c.file.status)
    const link = findLink(c, linkId)
    if (!link) return invalid({ linkId: 'not_in_the_graph' })
    if (link.origin !== 'read' || (link.state !== 'validated' && link.state !== 'declared'))
      return invalid({ linkId: 'not_reportable' })
    const refused: Record<string, string> = {}
    const named = Array.isArray(input.inexact) ? (input.inexact as unknown[]) : []
    const inexact = LINK_INEXACT.filter((x) => named.includes(x))
    if (named.length === 0) refused.inexact = 'required'
    else if (inexact.length !== named.length) refused.inexact = 'unknown_choice'
    const text = typeof input.text === 'string' ? input.text.trim() : ''
    if (!text) refused.text = 'required'
    else if (text.length > OWNERSHIP_TEXT_MAX) refused.text = 'too_long'
    let documentId: string | null = null
    if (input.documentId !== undefined && input.documentId !== null && input.documentId !== '') {
      const doc = isUuid(input.documentId)
        ? (
            await c.tx
              .select({ id: t.document.id })
              .from(t.document)
              .where(
                and(
                  eq(t.document.id, input.documentId as string),
                  eq(t.document.holderId, c.file.holderId),
                  isNull(t.document.deletedAt),
                ),
              )
          )[0]
        : undefined
      if (doc) documentId = doc.id
      else refused.documentId = 'not_the_holders'
    }
    const page =
      input.page === undefined || input.page === null || input.page === ''
        ? null
        : Number.isInteger(input.page) &&
            (input.page as number) > 0 &&
            (input.page as number) <= 9999
          ? (input.page as number)
          : undefined
    if (page === undefined) refused.page = 'invalid'
    else if (page !== null && !documentId) refused.page = 'without_document'
    if (Object.keys(refused).length > 0) return invalid(refused)
    const open = (await registryReportsOf(c.tx, c.file.id)).some(
      (r) => r.link?.id === link.id && r.state === 'open',
    )
    if (open) return invalid({ linkId: 'reported' })
    await record(c.tx, w, {
      subjectType: 'investor_file',
      subjectId: c.file.id,
      holderId: c.file.holderId,
      action: REGISTRY_REPORTED,
      after: {
        lines: [],
        link: { id: link.id, inexact: inexact as LinkInexact[], page: page ?? null },
        ...(documentId ? { documentId } : {}),
      },
      reason: text,
    })
    await openReportTask(c.tx, w, c.file.id)
    await notify(c.tx, w, await staffUsers(c.tx, 'compliance'), {
      code: 'TASK',
      subjectType: 'investor_file',
      subjectId: c.file.id,
      target: `/conformite/entites/${c.file.id}`,
    })
    return ok(null)
  })
}

const validatedByOnevest = (): Outcome<null> => ({
  ok: false,
  status: 409,
  error: 'gate',
  gate: 'validated_by_onevest',
})

const statusNotRetained = (): Outcome<null> => ({
  ok: false,
  status: 409,
  error: 'gate',
  gate: 'status_not_retained',
})

const notAddedByTeam = (): Outcome<null> => ({
  ok: false,
  status: 409,
  error: 'gate',
  gate: 'not_added_by_team',
})

/** The assistant's proposal behind a link read from a document, accepted with its declaration. */
async function settleProposal(tx: Tx, w: Writer, linkId: string) {
  await tx
    .update(t.aiProposal)
    .set({ status: 'accepted', decidedBy: w.rights.userId, decidedAt: w.now })
    .where(
      and(
        eq(t.aiProposal.tool, 'graph.propose_relationship'),
        eq(t.aiProposal.status, 'proposed'),
        sql`${t.aiProposal.content}->>'relationshipId' = ${linkId}`,
      ),
    )
}

/** « Valider » a proposal: declared to 1vest as read. */
/**
 * Why « Valider » would refuse a reading's proposal as it stands, or null: a share without its
 * percentage, a total past 100 %, a loop, a link already drawn. The read says it before the click
 * (#897): the proposal then offers « Corriger » only, where its panel names the field.
 */
function validateRefusal(c: Pick<Context, 'view'>, link: TeamLink) {
  if (link.percentBp === null && (SHARE_TYPES as readonly string[]).includes(link.type)) {
    return invalid({ percentBp: 'required' })
  }
  return graphRefusal(
    c,
    { personId: link.fromPersonId, organisationId: link.fromOrganisationId },
    { to: link.toOrganisationId, type: link.type, percentBp: link.percentBp },
    link.id,
  )
}

async function validate(c: Context, w: Writer, link: TeamLink) {
  const refused = validateRefusal(c, link)
  if (refused) return refused
  await c.tx
    .update(t.relationship)
    .set({ status: 'declared', declaredBy: w.rights.userId, declaredAt: w.now })
    .where(and(eq(t.relationship.id, link.id), eq(t.relationship.status, 'proposed')))
  await settleProposal(c.tx, w, link.id)
  await line(c, w, {
    action: LINK_DECLARED,
    before: snapshot(link),
    after: { ...snapshot(link), status: 'declared' },
  })
  return ok(null)
}

/** « Écarter » a proposal, with an optional reason 1vest reads: out of the graph, restorable. */
async function discard(c: Context, w: Writer, link: TeamLink, reason: unknown) {
  const said = typeof reason === 'string' ? reason.trim() : ''
  if (said.length > OWNERSHIP_TEXT_MAX) return invalid({ reason: 'too_long' })
  await c.tx
    .update(t.relationship)
    .set({ removedAt: w.now })
    .where(and(eq(t.relationship.id, link.id), eq(t.relationship.status, 'proposed')))
  await line(c, w, {
    action: LINK_DISCARDED,
    before: snapshot(link),
    after: { ...snapshot(link), removed: true },
    reason: said || null,
  })
  return ok(null)
}

/** « Retirer » a link the team added: out of the graph and the calculation, restorable. */
async function remove(c: Context, w: Writer, link: TeamLink) {
  await c.tx.update(t.relationship).set({ removedAt: w.now }).where(eq(t.relationship.id, link.id))
  await line(c, w, {
    action: LINK_CLIENT_REMOVED,
    before: snapshot(link),
    after: { ...snapshot(link), removed: true },
  })
  return ok(null)
}

/**
 * « Rétablir la proposition » (back to validate) or « Rétablir le lien » (back declared, dated
 * today, v50 11 b), once the graph still takes it.
 */
async function restore(c: Context, w: Writer, linkId: string): Promise<Outcome<null>> {
  if (!isOpen(c.file)) return wrongStatus(c.file.status)
  const aside = await setAsideLinks(
    c.tx,
    c.view.subject,
    c.view.nodes.filter((n) => n.kind === 'organisation').map((n) => n.id),
  )
  const row = aside.find((r) => r.id === linkId)
  // Only a link of this entity's graph the team set aside comes back; any other id is unknown here,
  // never told apart from one of another entity's.
  if (!row) return invalid({ linkId: 'not_set_aside' })
  const from = { personId: row.fromPersonId, organisationId: row.fromOrganisationId }
  const p = {
    to: row.toOrganisationId as string,
    type: row.type as LinkType,
    percentBp: row.percentageBp,
  }
  const proposal = row.proposedBy === 'reading'
  // A link 1vest refused, then removed, comes back refused, its refusal kept: the team corrects
  // it (« Déclarer le lien corrigé ») and its refuser is told then, never by a restore.
  const refusedBefore = row.status === 'to_correct'
  // A reading's proposal comes back as the reading made it, to validate: its total is checked
  // then (« Valider »), as any proposal's, and a refused link's at its correction; a link the
  // team declared is checked now.
  const refused = graphRefusal(c, from, p, row.id, !proposal && !refusedBefore)
  if (refused) return refused
  await c.tx
    .update(t.relationship)
    .set(
      proposal || refusedBefore
        ? { removedAt: null }
        : { removedAt: null, status: 'declared', declaredBy: w.rights.userId, declaredAt: w.now },
    )
    .where(eq(t.relationship.id, row.id))
  await line(c, w, {
    action: LINK_RESTORED,
    before: { linkId: row.id, status: row.status, removed: true },
    after: {
      linkId: row.id,
      from: row.fromPersonId ?? row.fromOrganisationId,
      to: row.toOrganisationId,
      type: row.type,
      percentBp: row.percentageBp,
      status: proposal ? 'proposed' : refusedBefore ? 'to_correct' : 'declared',
    },
  })
  return ok(null)
}

/**
 * « Valider le lien corrigé » (a proposal, v30 4), « Enregistrer le lien » (one the team added,
 * v50 11 a) and « Déclarer le lien corrigé » (one 1vest refused, v50 16 c): the link as the
 * panel now says it, declared. The refused version stays in the line (`LINK_CLIENT_CORRECTED`,
 * read by BO-42 as « Avant la correction ») and its refuser is told.
 */
async function correct(
  c: Context,
  w: Writer,
  link: TeamLink,
  input: LinkInput,
  how: 'proposal' | 'edit' | 'refusal',
) {
  const parsed = await parse(c, input)
  if (!parsed.ok) return invalid(parsed.errors)
  const p = parsed.value
  const from = await resolveFrom(c, w, p)
  if (!from) return invalid({ to: 'cycle' })
  const refused = graphRefusal(c, from, p, link.id)
  if (refused) return refused
  const ownFlags =
    how !== 'proposal' &&
    !!from.organisationId &&
    link.fromOrganisationId === from.organisationId &&
    c.view.flags.has(from.organisationId)
  // A status 1vest did not retain is not declared again by the team (D1 (suite) v62 20 d): to
  // contest it, « Aide et contact ».
  if (ownFlags && p.from.kind === 'organisation') {
    const decided = c.view.statusDecisions.get(from.organisationId as string)
    if (statusesOf(p.from.flags).some((s) => decided?.get(s)?.kind === 'not_retained')) {
      return statusNotRetained()
    }
  }
  const now = w.now
  await c.tx
    .update(t.relationship)
    .set({
      ...columns(p, from),
      status: 'declared',
      ...(how === 'edit' ? { modifiedAt: now } : { declaredBy: w.rights.userId, declaredAt: now }),
      // A link read from a document that the team corrects into a legal representative (a
      // proposal, or after a refusal) is the team's declaration: drawn on its page, decided in
      // BO-42 block 4 as the client's (D3 v228).
      ...(how !== 'edit' && p.type === 'legal_representative' ? { proposedBy: 'client' } : {}),
    })
    .where(eq(t.relationship.id, link.id))
  if (how === 'proposal') await settleProposal(c.tx, w, link.id)
  const after = {
    linkId: link.id,
    from: from.personId ?? from.organisationId,
    to: p.to,
    type: p.type,
    percentBp: p.percentBp,
    status: 'declared',
    startsOn: p.startsOn,
    sourceDocumentId: p.sourceDocumentId,
    sourcePage: p.sourcePage,
    // The link that holds the entity the team added: its panel still says its flags.
    ...extras(p, from, ownFlags),
  }
  if (how === 'refusal') {
    await line(c, w, {
      action: LINK_TEAM_CORRECTED,
      before: {
        ...snapshot(link),
        declaredAt: link.declaredAt?.toISOString() ?? null,
        refusedAt: link.refusedAt?.toISOString() ?? null,
        refusedBy: link.refusedBy ?? null,
        refusedReason: link.refusedReason ?? null,
      },
      after,
    })
    if (link.refusedBy) {
      await notify(c.tx, w, [link.refusedBy], {
        code: 'LINK_CORRECTED',
        subjectType: 'investor_file',
        subjectId: c.file.id,
        target: `/conformite/entites/${c.file.id}`,
      })
    }
  } else {
    await line(c, w, {
      action: how === 'edit' ? LINK_CLIENT_EDITED : LINK_PROPOSAL_CORRECTED,
      before: snapshot(link),
      after,
    })
  }
  return ok(null)
}

export type { Line }

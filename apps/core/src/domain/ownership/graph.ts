import { and, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { GRAPH_TYPES, LINK_TYPES, type LinkType, type RuleLink } from './rules'

/**
 * An entity's ownership graph as the database holds it (`app.relationship`): every link not
 * rejected, removed by the team nor ended, from the entity up to the natural persons, and the nodes they name. Loaded
 * by organisation, not by file, so that compliance's review (BO-42) and the entity's own tunnel
 * (INV-63) read the same graph, each behind its own right.
 */

export type GraphLink = RuleLink & {
  proposedBy: 'reading' | 'staff' | 'client' | null
  sourceDocumentId: string | null
  /** The page the team cited (INV-63); a reading's is its proposal's (`readingPages`). */
  sourcePage: number | null
  validatedBy: string | null
  validatedAt: Date | null
  /** The team's declaration (INV-63, #721 of 13/12): who, when; its last change. */
  declaredBy: string | null
  declaredAt: Date | null
  modifiedAt: Date | null
  /** Compliance's latest refusal of the declaration: kept once the team corrects the link. */
  refusedBy: string | null
  refusedAt: Date | null
  refusedReason: string | null
  createdAt: Date
}

export type GraphNode =
  | {
      id: string
      kind: 'person'
      name: string
      firstNames: string
      lastName: string
      /** « M. » or « Mme », to agree a word with the person (« Candidate, à confirmer »). */
      civility: string | null
    }
  | {
      id: string
      kind: 'organisation'
      name: string
      legalForm: string | null
      place: { city: string | null; country: string | null } | null
      subscriber: boolean
    }

/** A graph is never deeper than this; a cycle never ends. */
const MAX_LEVELS = 12

const today = (now: Date) => now.toISOString().slice(0, 10)

/**
 * The links into `subject` and, level by level, into each entity that holds it. Into the subject
 * the legal representatives too (the rules' fallback); into the entities above, the ownership and
 * control links only.
 */
export async function loadGraph(db: Database | Tx, subject: string, now: Date) {
  const links: GraphLink[] = []
  const seen = new Set<string>([subject])
  let level = [subject]
  for (let depth = 0; depth < MAX_LEVELS && level.length > 0; depth++) {
    const types: readonly LinkType[] = depth === 0 ? LINK_TYPES : GRAPH_TYPES
    const rows = await db
      .select()
      .from(t.relationship)
      .where(
        and(
          inArray(t.relationship.toOrganisationId, level),
          inArray(t.relationship.type, [...types]),
          ne(t.relationship.status, 'rejected'),
          // A proposal the team discarded or a link it removed (INV-63): out, kept, restorable.
          isNull(t.relationship.removedAt),
          or(isNull(t.relationship.endsOn), gte(t.relationship.endsOn, today(now))),
        ),
      )
      .orderBy(t.relationship.createdAt, t.relationship.id)
    const next: string[] = []
    for (const r of rows) {
      if (!r.toOrganisationId || r.status === 'rejected') continue
      links.push({
        id: r.id,
        fromPersonId: r.fromPersonId,
        fromOrganisationId: r.fromOrganisationId,
        toOrganisationId: r.toOrganisationId,
        type: r.type as LinkType,
        percentBp: r.percentageBp,
        status: r.status,
        proposedBy: (r.proposedBy as GraphLink['proposedBy']) ?? null,
        sourceDocumentId: r.sourceDocumentId,
        sourcePage: r.sourcePage,
        validatedBy: r.validatedBy,
        validatedAt: r.validatedAt,
        declaredBy: r.declaredBy,
        declaredAt: r.declaredAt,
        modifiedAt: r.modifiedAt,
        refusedBy: r.refusedBy,
        refusedAt: r.refusedAt,
        refusedReason: r.refusedReason,
        createdAt: r.createdAt,
      })
      if (r.fromOrganisationId && !seen.has(r.fromOrganisationId)) {
        seen.add(r.fromOrganisationId)
        next.push(r.fromOrganisationId)
      }
    }
    level = next
  }
  return { subject, links, nodes: await nodesOf(db, subject, links) }
}

/** The nodes of a graph's links, the subject first, then by name. */
export async function nodesOf(
  db: Database | Tx,
  subject: string,
  links: Pick<RuleLink, 'fromPersonId' | 'fromOrganisationId' | 'toOrganisationId'>[],
) {
  const organisations = [
    ...new Set([
      subject,
      ...links.flatMap((l) => [
        l.toOrganisationId,
        ...(l.fromOrganisationId ? [l.fromOrganisationId] : []),
      ]),
    ]),
  ]
  const people = [...new Set(links.flatMap((l) => (l.fromPersonId ? [l.fromPersonId] : [])))]
  const orgs = await db
    .select({
      id: t.organisation.id,
      legalName: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      address: t.organisation.address,
      jurisdiction: t.organisation.jurisdiction,
    })
    .from(t.organisation)
    .where(inArray(t.organisation.id, organisations))
  const persons =
    people.length > 0
      ? await db
          .select({
            id: t.person.id,
            firstNames: t.person.firstNames,
            lastName: t.person.lastName,
            civility: t.person.civility,
          })
          .from(t.person)
          .where(inArray(t.person.id, people))
      : []
  const nodes: GraphNode[] = [
    ...orgs.map((o) => ({
      id: o.id,
      kind: 'organisation' as const,
      name: o.legalName,
      legalForm: o.legalForm,
      place:
        o.address || o.jurisdiction
          ? { city: o.address?.city ?? null, country: o.address?.country ?? o.jurisdiction ?? null }
          : null,
      subscriber: o.id === subject,
    })),
    ...persons.map((p) => ({
      id: p.id,
      kind: 'person' as const,
      name: `${p.firstNames} ${p.lastName}`.trim(),
      firstNames: p.firstNames,
      lastName: p.lastName,
      civility: p.civility,
    })),
  ]
  return nodes.sort((a, b) =>
    a.id === subject ? -1 : b.id === subject ? 1 : a.name.localeCompare(b.name, 'fr'),
  )
}

/**
 * The page a reading found a link on (« Lu sur : statuts de la SC, page 4 »), from the
 * assistant's proposal that named it.
 */
export async function readingPages(db: Database | Tx, linkIds: string[]) {
  const pages = new Map<string, number>()
  if (linkIds.length === 0) return pages
  const rows = await db
    .select({ content: t.aiProposal.content })
    .from(t.aiProposal)
    .where(
      and(
        eq(t.aiProposal.tool, 'graph.propose_relationship'),
        inArray(sql<string>`${t.aiProposal.content}->>'relationshipId'`, linkIds),
      ),
    )
    .orderBy(desc(t.aiProposal.createdAt))
  for (const { content } of rows) {
    const id = content.relationshipId
    const page = content.page
    if (typeof id === 'string' && typeof page === 'number' && !pages.has(id)) {
      pages.set(id, page)
    }
  }
  return pages
}

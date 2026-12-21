import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { readPiece } from '../files/address-reading'
import { SUBMITTABLE } from '../files/service'
import { atomically, forbidden, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { closesCycle, type RuleLink } from '../ownership/rules'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import { currentFile, type FileOf, reach } from './entity-file'
import { knownPeople, ownershipView } from './entity-ownership-view'

/**
 * The automatic reading of the ownership chart and the capitalisation table (PRD 10 INV-63; D1
 * (suite) v30 points 1 to 3): the piece filed on its item of « Détention et contrôle » is read by
 * the engine of the paper form (« Lecture du document… » on its line), and each link it reads is
 * proposed in the graph, dashed, « Proposé d'après {document}, page {n} », for the team to validate,
 * correct or discard (MI-21). A proposal, never a declaration: nothing counts for the candidates
 * before the team validates it, and compliance still decides (#721). Each reading counts in the
 * day's share (`readPiece`).
 */
export const OWNERSHIP_KINDS = ['ownership_chart', 'share_register'] as const

/**
 * The items whose piece is read for its links: the section's two, and the articles the adviser
 * files at step 2 (D2 v215 `PAR-22-societe-saisie` 4 and 9: « leur lecture propose les associés »).
 * The articles are read on the adviser's drop only; their line is the adviser's (`readingsOf`
 * keeps the section's two).
 */
const READ_KINDS = [...OWNERSHIP_KINDS, 'articles_of_association'] as const
/** The timeline's line of a reading: the piece, how many links it proposed; never the links. */
export const OWNERSHIP_READ = 'entity_file.ownership_read'

/** The natures a chart or a table gives; control by other means is never read (rule 2). */
export const READ_NATURES = [
  'owns_capital',
  'owns_voting_rights',
  'usufruct',
  'bare_ownership',
] as const
export type ReadNature = (typeof READ_NATURES)[number]

export type OwnershipReadLink = {
  /** Who holds: a natural person by their names, or an entity by its name, as printed. */
  holder:
    | { kind: 'person'; firstNames: string | null; lastName: string | null }
    | { kind: 'entity'; name: string | null }
  /** The entity held, as printed; null for the document's own entity. */
  held: string | null
  nature: ReadNature | null
  /** As printed, 0 to 100. */
  percent: number | null
  page: number | null
}
export type OwnershipRead = { links: OwnershipReadLink[] }
export type OwnershipEngine = { ownership(scan: Scan): Promise<OwnershipRead> }

/** The item's statuses whose piece is read: received, or in review (its replacement). */
const READABLE = ['received', 'in_review'] as const
/** A chart is a page or a few: more read links than this is a misreading, kept to this many. */
export const READ_MAX = 40

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
const named = (v: string | null | undefined, max = 200) =>
  typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null

/** A share as basis points: more than 0, at most 100 %; else no percentage was read. */
export function shareOf(percent: number | null): number | null {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return null
  const bp = Math.round(percent * 100)
  return bp > 0 && bp <= 10_000 ? bp : null
}

/**
 * The links worth proposing, as read: a holder named, a nature among the chart's, a share.
 * Anything else is left to the team's hand (« Ajouter un lien à la main »).
 */
export function readable(read: OwnershipRead): OwnershipReadLink[] {
  return (Array.isArray(read?.links) ? read.links : [])
    .filter(
      (l) =>
        l &&
        l.nature !== null &&
        (READ_NATURES as readonly string[]).includes(l.nature) &&
        shareOf(l.percent) !== null &&
        (l.holder?.kind === 'person'
          ? named(l.holder.firstNames) !== null && named(l.holder.lastName) !== null
          : l.holder?.kind === 'entity' && named(l.holder.name) !== null),
    )
    .slice(0, READ_MAX)
}

export type ReadingState = {
  /** The item of the section, and the piece read on it (its current one), by its file's name. */
  itemId: string
  /** « Organigramme » or « Registre des titres ou table de capitalisation ». */
  kind: string
  documentId: string
  name: string
  /** When it was read; null while it waits to be read (« en attente de lecture »). */
  at: string | null
  /** Links proposed; null when the piece could not be read, or is not read yet. */
  found: number | null
}

/**
 * The latest reading of each item's current piece (v30 2): « lu le … · aucun lien trouvé », « Ce
 * document n'a pas pu être lu ». A piece replaced since has no reading yet.
 */
export async function readingsOf(db: Database | Tx, fileId: string): Promise<ReadingState[]> {
  const items = await db
    .select({
      id: t.requirement.id,
      kind: t.requirement.kind,
      documentId: t.requirement.documentId,
      status: t.requirement.status,
      name: sql<string>`coalesce(${t.document.fileName}, ${t.document.title})`,
    })
    .from(t.requirement)
    .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        inArray(t.requirement.kind, [...OWNERSHIP_KINDS]),
      ),
    )
  if (items.length === 0) return []
  const rows = await db
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, OWNERSHIP_READ),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  // A piece whose links were proposed with it (the seed's, read before this line existed) reads as
  // read: never read a second time on the page.
  const docs = items.flatMap((i) => (i.documentId ? [i.documentId] : []))
  const proposedWith =
    docs.length > 0
      ? await db
          .select({
            documentId: t.relationship.sourceDocumentId,
            n: sql<number>`count(*)::int`,
            at: sql<Date>`min(${t.relationship.createdAt})`,
          })
          .from(t.relationship)
          .where(
            and(
              inArray(t.relationship.sourceDocumentId, docs),
              eq(t.relationship.proposedBy, 'reading'),
            ),
          )
          .groupBy(t.relationship.sourceDocumentId)
      : []
  const out: ReadingState[] = []
  for (const item of items) {
    if (!item.documentId) continue
    const latest = rows.find((r) => {
      const a = r.after as { requirementId?: unknown; documentId?: unknown } | null
      return a?.requirementId === item.id && a.documentId === item.documentId
    })
    if (!latest) {
      const seeded = proposedWith.find((r) => r.documentId === item.documentId)
      if (seeded)
        out.push({
          itemId: item.id,
          kind: item.kind,
          documentId: item.documentId,
          name: item.name,
          at: new Date(seeded.at).toISOString(),
          found: seeded.n,
        })
      // Not read yet, and readable: the page reads it (« en attente de lecture »).
      else if ((READABLE as readonly string[]).includes(item.status))
        out.push({
          itemId: item.id,
          kind: item.kind,
          documentId: item.documentId,
          name: item.name,
          at: null,
          found: null,
        })
      continue
    }
    const found = (latest.after as { found?: unknown }).found
    out.push({
      itemId: item.id,
      kind: item.kind,
      documentId: item.documentId,
      name: item.name,
      at: latest.at.toISOString(),
      found: typeof found === 'number' ? found : null,
    })
  }
  return out
}

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/ownership-reading` `{ requirementId }`: the
 * item « Organigramme » or « Registre des titres ou table de capitalisation » whose piece was
 * just filed. Read by who may fill the file, while it is open to the team; its links proposed in
 * the graph. A reading that fails keeps the piece (« Bien reçu ») and says so on its line. The route
 * answers INV-63's read.
 */
export async function readEntityOwnership(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: OwnershipEngine | null,
  of: FileOf,
  input: { requirementId?: unknown },
): Promise<Outcome<null>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  // A reader of the entity is told no, as for the accounts: they read the section.
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  const id = input.requirementId
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return notFound()
  const [item] = await db
    .select({
      status: t.requirement.status,
      documentId: t.requirement.documentId,
      kind: t.requirement.kind,
    })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.id, id.toLowerCase()),
        eq(t.requirement.investorFileId, known.id),
        inArray(t.requirement.kind, [...READ_KINDS]),
      ),
    )
  if (!item) return notFound()
  if (!item.documentId || !(READABLE as readonly string[]).includes(item.status))
    return wrongStatus(item.status)
  // A piece read once is not read again (a reload, a second call): what it proposed stays in the
  // graph and its line says so; no second share of the day. A reading that failed may be retried.
  const done = (await readingsOf(db, known.id)).find(
    (r) => r.itemId === id.toLowerCase() && r.documentId === item.documentId,
  )
  if (done && done.at !== null && done.found !== null) return ok(null)
  // The right to fill, the file open to the team, the piece the holder's, the day's share. The
  // engine's failure is the piece's state, not an error of the page (v30 2, « Bien reçu »).
  const read = await readPiece(
    db,
    w,
    storage,
    known.id,
    { documentId: item.documentId },
    item.kind,
    engine
      ? async (scan) => {
          try {
            return await engine.ownership(scan)
          } catch (e) {
            if (e instanceof ReadingUnavailable) return null
            throw e
          }
        }
      : null,
  )
  if (!read.ok) return read
  const documentId = item.documentId
  const written = await atomically(db, async (tx) => {
    // The engine took seconds: the file and the item read again under lock. A file sent
    // meanwhile, or a piece replaced, takes nothing from what was read.
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, known.id))
      .for('update')
    if (!file || !(SUBMITTABLE as readonly string[]).includes(file.status)) return ok(null)
    const [still] = await tx
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(and(eq(t.requirement.id, id.toLowerCase()), eq(t.requirement.documentId, documentId)))
      .for('update')
    if (!still) return ok(null)
    const found =
      read.value.read === null ? null : await propose(tx, w, file, documentId, read.value.read)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: OWNERSHIP_READ,
      after: { requirementId: id.toLowerCase(), documentId, found },
      // The team reads it on the piece's line: « lu le … · aucun lien trouvé ».
      staffOnly: false,
    })
    return ok(null)
  })
  return written
}

/**
 * The links read, proposed in the graph: each holder and each entity held matched by name to a
 * node of the graph or a person the file knows, else created; a link the graph has already, one
 * that would close a loop, or one whose entity held never joins the graph, is left out. Returns how
 * many were proposed.
 */
async function propose(
  tx: Tx,
  w: Writer,
  file: typeof t.investorFile.$inferSelect,
  documentId: string,
  read: OwnershipRead,
): Promise<number> {
  const view = await ownershipView(tx, file, w.now)
  if (!view) return 0
  const wanted = readable(read)
  if (wanted.length === 0) return 0
  const people = await knownPeople(tx, file.holderId, view, w.now)
  const orgs = new Map<string, string>()
  for (const n of view.nodes) if (n.kind === 'organisation') orgs.set(norm(n.name), n.id)
  const links: RuleLink[] = view.links
    .filter((l) => l.state !== 'register')
    .map((l) => ({
      id: l.id,
      fromPersonId: l.fromPersonId,
      fromOrganisationId: l.fromOrganisationId,
      toOrganisationId: l.toOrganisationId,
      type: l.type,
      percentBp: l.percentBp,
      status: l.state as RuleLink['status'],
    }))
  // What this piece proposed before, the team's discards and removals included: read again, it is
  // not proposed twice.
  const before = await tx
    .select({
      fromPersonId: t.relationship.fromPersonId,
      fromOrganisationId: t.relationship.fromOrganisationId,
      toOrganisationId: t.relationship.toOrganisationId,
      type: t.relationship.type,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.relationship)
    .leftJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .where(eq(t.relationship.sourceDocumentId, documentId))
  // Its holders are known by name, out of the graph too (a proposal discarded).
  for (const b of before) {
    if (
      b.fromPersonId &&
      b.firstNames !== null &&
      b.lastName !== null &&
      !people.some((p) => p.id === b.fromPersonId)
    )
      people.push({ id: b.fromPersonId, firstNames: b.firstNames, lastName: b.lastName })
    if (b.fromOrganisationId && b.legalName !== null && !orgs.has(norm(b.legalName)))
      orgs.set(norm(b.legalName), b.fromOrganisationId)
  }
  // The entities the graph reaches: the subject, and every entity holding into it.
  const reached = new Set<string>([view.subject])
  for (const l of links) if (l.fromOrganisationId) reached.add(l.fromOrganisationId)
  const entityOf = async (name: string) => {
    const key = norm(name)
    const knownId = orgs.get(key)
    if (knownId) return knownId
    const [org] = await tx
      .insert(t.organisation)
      .values({ kind: 'legal_entity', legalName: name })
      .returning({ id: t.organisation.id })
    orgs.set(key, org?.id as string)
    return org?.id as string
  }
  const personOf = async (firstNames: string, lastName: string) => {
    const key = norm(`${firstNames} ${lastName}`)
    const knownPerson = people.find((p) => norm(`${p.firstNames} ${p.lastName}`) === key)
    if (knownPerson) return knownPerson.id
    const [person] = await tx
      .insert(t.person)
      .values({ firstNames, lastName })
      .returning({ id: t.person.id })
    people.push({ id: person?.id as string, firstNames, lastName } as (typeof people)[number])
    return person?.id as string
  }
  // A chart reads top-down, the subject last: what holds an entity not reached yet waits for the
  // link that reaches it.
  let pending = wanted
  let proposed = 0
  for (let pass = 0; pass < READ_MAX && pending.length > 0; pass++) {
    const next: OwnershipReadLink[] = []
    for (const l of pending) {
      const heldName = named(l.held)
      const to = heldName === null ? view.subject : orgs.get(norm(heldName))
      if (!to || !reached.has(to)) {
        next.push(l)
        continue
      }
      const type = l.nature as ReadNature
      const percentBp = shareOf(l.percent)
      let fromPersonId: string | null = null
      let fromOrganisationId: string | null = null
      if (l.holder.kind === 'person')
        fromPersonId = await personOf(
          named(l.holder.firstNames) as string,
          named(l.holder.lastName) as string,
        )
      else {
        const name = named(l.holder.name) as string
        // The document's own entity never holds itself.
        if (orgs.get(norm(name)) === view.subject) continue
        fromOrganisationId = await entityOf(name)
      }
      const from = fromPersonId ?? fromOrganisationId
      if (
        [...links, ...before].some(
          (x) =>
            x.type === type &&
            x.toOrganisationId === to &&
            (x.fromPersonId ?? x.fromOrganisationId) === from,
        )
      )
        continue
      if (fromOrganisationId && closesCycle(links, fromOrganisationId, to)) continue
      const page =
        typeof l.page === 'number' && Number.isInteger(l.page) && l.page > 0 && l.page < 10_000
          ? l.page
          : null
      const [row] = await tx
        .insert(t.relationship)
        .values({
          fromPersonId,
          fromOrganisationId,
          toOrganisationId: to,
          type,
          percentageBp: percentBp,
          proposedBy: 'reading',
          status: 'proposed',
          sourceDocumentId: documentId,
          sourcePage: page,
        })
        .returning({ id: t.relationship.id })
      // The reading's proposal, as the assistant's are kept: its page and piece (`readingPages`).
      await tx.insert(t.aiProposal).values({
        userId: w.rights.userId,
        holderId: file.holderId,
        tool: 'graph.propose_relationship',
        content: { relationshipId: row?.id, documentId, page },
      })
      links.push({
        id: row?.id as string,
        fromPersonId,
        fromOrganisationId,
        toOrganisationId: to,
        type,
        percentBp,
        status: 'proposed',
      })
      if (fromOrganisationId) reached.add(fromOrganisationId)
      proposed++
    }
    if (next.length === pending.length) break
    pending = next
  }
  return proposed
}

/**
 * A document the team adds from the panel (« Ajouter un document », v30 3): filed on the file
 * under this category, it joins the section's pieces (`documentsOf`) and proves a link typed by hand.
 */
export const OWNERSHIP_PROOF = 'ownership_proof'

/** What the panel pre-fills from a link read (v30 3 b): the holder, the node held, the nature. */
export type PanelRead = {
  holder: OwnershipReadLink['holder']
  /** The node of the graph held, matched by name; the subject when none is printed. */
  to: string | null
  nature: ReadNature
  percentBp: number
  page: number | null
}

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/ownership-reading` `{ documentId }`: the
 * document just added from the panel, read for the panel to pre-fill (« Lu sur le document »).
 * Nothing is proposed in the graph: the team adds the link itself, the document as its proof. Its
 * links in reading order, each held entity matched to the graph; `found` null when it could not be
 * read. The same right, the same day's share, as a piece of an item.
 */
export async function readOwnershipProof(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: OwnershipEngine | null,
  of: FileOf,
  input: { documentId?: unknown },
): Promise<Outcome<{ documentId: string; found: number | null; links: PanelRead[] }>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  const id = input.documentId
  // Only a proof filed on this file: a piece of another file is never read here.
  const [doc] =
    typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
      ? await db
          .select({ id: t.document.id, category: t.document.category })
          .from(t.document)
          .where(
            and(
              eq(t.document.id, id.toLowerCase()),
              eq(t.document.investorFileId, known.id),
              // The articles filed on this file prove a link too (D2 v215 1: « Statuts à jour »).
              inArray(t.document.category, [OWNERSHIP_PROOF, 'articles_of_association']),
              isNull(t.document.deletedAt),
            ),
          )
      : []
  if (!doc) return notFound()
  const read = await readPiece(
    db,
    w,
    storage,
    known.id,
    { documentId: doc.id },
    doc.category,
    engine
      ? async (scan) => {
          try {
            return await engine.ownership(scan)
          } catch (e) {
            if (e instanceof ReadingUnavailable) return null
            throw e
          }
        }
      : null,
  )
  if (!read.ok) return read
  if (read.value.read === null) return ok({ documentId: doc.id, found: null, links: [] })
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, known.id))
  const view = file ? await ownershipView(db, file, w.now) : null
  const byName = new Map<string, string>()
  for (const n of view?.nodes ?? []) if (n.kind === 'organisation') byName.set(norm(n.name), n.id)
  const links = readable(read.value.read).map((l) => {
    const held = named(l.held)
    return {
      holder: l.holder,
      to: held === null ? (view?.subject ?? null) : (byName.get(norm(held)) ?? null),
      nature: l.nature as ReadNature,
      percentBp: shareOf(l.percent) as number,
      page:
        typeof l.page === 'number' && Number.isInteger(l.page) && l.page > 0 && l.page < 10_000
          ? l.page
          : null,
    }
  })
  return ok({ documentId: doc.id, found: links.length, links })
}

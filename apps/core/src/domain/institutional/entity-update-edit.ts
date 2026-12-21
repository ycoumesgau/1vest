import { and, desc, eq, gte, inArray, isNull, max, ne, notInArray, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { loadGraph } from '../ownership/graph'
import type { Tx, Writer } from '../write'
import { sectionOf } from './entity-file'
import type { Card } from './entity-update'
import { proposedOf } from './funds-pending'
import { declareFundStatus } from './vehicle'

/**
 * INV-71, one card of an entity's open update being changed (D1 (suite) v61 4 a-f): what its
 * section holds when « Modifier », « Fournir » or « Reprendre » opens it (the snapshot), what
 * changed since (« 1 changement : IBAN, lu sur le nouveau RIB »), and « Annuler la modification »,
 * which puts the section back as the snapshot kept it. What is typed in the section is written as
 * anywhere else (it keeps itself); the snapshot is the only way back.
 *
 * Each card's section is the rows its writes change (`ACTION_CARD`): its blocks (versioned: a
 * block goes back as a new version with the former content, as a person's cancelled update,
 * `files/cancel-update.ts`), its items and their pieces, the people on the file with their names
 * and powers (« Personnes »), the links of the entity's graph and its signature rule
 * (« Détention et contrôle »). A signature given, an e-mail sent and compliance's decisions are
 * facts the timeline and their own tables keep: a cancel restores the file's rows, never them.
 */

/** The lines of an edit, on the file, naming its card in `after.section`. */
export const EDIT_STARTED = 'entity_update.section_started'
export const EDIT_SAVED = 'entity_update.section_saved'
export const EDIT_CANCELLED = 'entity_update.section_cancelled'

/** The blocks each card's section writes. */
const CARD_BLOCKS: Readonly<Record<Card, readonly BlockKind[]>> = {
  identity: ['identity'],
  ownership: [],
  people: [],
  tax: ['tax_residence'],
  funds_and_account: ['bank_details'],
}

type BlockKind = (typeof t.fileBlockKind.enumValues)[number]
type LinkType = (typeof t.relationshipType.enumValues)[number]

/** The powers a person holds over the entity: « Personnes »'s, not the graph's. */
const POWER_TYPES: readonly LinkType[] = ['legal_representative', 'authorised_signatory']

type BlockMark = { kind: BlockKind; id: string | null }
type ItemRow = {
  id: string
  status: (typeof t.requirementStatus.enumValues)[number]
  documentId: string | null
  rejectionReason: string | null
  rejectionCode: string | null
  rejectionComment: string | null
  waivedReason: string | null
  waiverRequestReason: string | null
  dueOn: string | null
  expiresOn: string | null
  decidedBy: string | null
  decidedAt: string | null
}
type DocRow = { id: string; deletedAt: string | null; personId: string | null }
type PersonRow = Omit<
  typeof t.filePerson.$inferSelect,
  'addedAt' | 'removedAt' | 'createdAt' | 'updatedAt'
> & { addedAt: string | null; removedAt: string | null }
type NameRow = { id: string; lastName: string; firstNames: string }
type LinkRow = Omit<
  typeof t.relationship.$inferSelect,
  'validatedAt' | 'declaredAt' | 'modifiedAt' | 'refusedAt' | 'removedAt' | 'createdAt'
> & {
  validatedAt: string | null
  declaredAt: string | null
  modifiedAt: string | null
  refusedAt: string | null
  removedAt: string | null
}
type RuleRow = Pick<
  typeof t.holder.$inferSelect,
  | 'signatureRule'
  | 'signatureLimit'
  | 'signatureRulePeople'
  | 'signatureRuleDocumentId'
  | 'signatureRuleReference'
>

/** A card's section as « Modifier » found it. */
export type Snapshot = {
  blocks: BlockMark[]
  items: ItemRow[]
  documents: DocRow[]
  persons: PersonRow[]
  names: NameRow[]
  links: LinkRow[]
  rule: RuleRow | null
}

/**
 * What changed in the section since the edit opened, as the bar names it (4 a): a field of a
 * block (`readOnNew`: the value is the one read on the piece that replaced the former, « lu sur
 * le nouveau RIB »), a block's piece replaced, an item's piece, a person added, removed, changed
 * or given a new identity piece, a person's powers, a link of the graph named by whoever holds or
 * controls (D1 (suite) v67 1 d: added, removed, changed, its proof replaced), the signature rule.
 */
export type EditChange =
  | { kind: 'field'; block: BlockKind; field: string; readOnNew: boolean }
  | { kind: 'block_piece'; block: BlockKind }
  | { kind: 'item'; itemKind: string }
  | { kind: 'person'; how: 'added' | 'removed' | 'changed' | 'piece'; name: string }
  | { kind: 'powers'; name: string }
  | { kind: 'link'; how: 'added' | 'removed' | 'changed' | 'piece'; name: string }
  | { kind: 'rule' }

type FileRef = { id: string; holderId: string }

const iso = (d: Date | null) => (d ? d.toISOString() : null)
const date = (s: string | null) => (s ? new Date(s) : null)
/** A value with its objects' keys sorted: a snapshot comes back from `jsonb` in its own order. */
const canonical = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object' && !(v instanceof Date)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
        )
      : v
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null))

/** The entity's organisation, the subject of its graph. */
async function subjectOf(db: Database | Tx, holderId: string) {
  const [h] = await db
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return h?.organisationId ?? null
}

/** The items of the card's section on the file. */
async function itemsOf(db: Database | Tx, fileId: string, card: Card) {
  const rows = await db.select().from(t.requirement).where(eq(t.requirement.investorFileId, fileId))
  return rows.filter((r) => sectionOf(r.kind) === card)
}

/** The current blocks of the card's section. */
async function currentBlocks(db: Database | Tx, fileId: string, card: Card) {
  const kinds = CARD_BLOCKS[card]
  if (kinds.length === 0) return []
  return db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        inArray(t.fileBlock.kind, [...kinds]),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
}

/** The organisations of the entity's graph, its own first. */
async function graphOrganisations(db: Database | Tx, subject: string, now: Date) {
  const graph = await loadGraph(db, subject, now)
  const ids = new Set<string>([subject])
  for (const l of graph.links) {
    if (l.toOrganisationId) ids.add(l.toOrganisationId)
    if (l.fromOrganisationId) ids.add(l.fromOrganisationId)
  }
  return ownOrganisations(db, subject, [...ids])
}

/**
 * Of `ids`, the organisations whose links are this entity's section: its own, and those of its
 * graph that are no other holder's (another entity's owners are its own file's, never this one's).
 */
async function ownOrganisations(db: Database | Tx, subject: string, ids: string[]) {
  const others = new Set(
    (
      await db
        .select({ organisationId: t.holder.organisationId })
        .from(t.holder)
        .where(inArray(t.holder.organisationId, ids))
    ).flatMap((h) => (h.organisationId && h.organisationId !== subject ? [h.organisationId] : [])),
  )
  return ids.filter((id) => !others.has(id))
}

/**
 * A link the team added during the change, and may take back as its own route would (`syncPowers`,
 * the graph's « Retirer »): proposed or declared by the team and still undecided. One a reading or the staff
 * proposed, or that 1vest decided, stays.
 */
const teamsOwn = (l: {
  proposedBy: string | null
  status: string
  validatedBy: string | null
  refusedBy: string | null
}) =>
  l.proposedBy === 'client' &&
  ['proposed', 'declared'].includes(l.status) &&
  !l.validatedBy &&
  !l.refusedBy

/** A link 1vest has not decided since `was`: the team's gestures on it are put back. */
const undecidedSince = (
  l: { validatedBy: string | null; refusedBy: string | null },
  was: { validatedBy: string | null; refusedBy: string | null },
) =>
  (l.validatedBy ?? null) === (was.validatedBy ?? null) &&
  (l.refusedBy ?? null) === (was.refusedBy ?? null)

/**
 * The links of the card's section: the people's powers over the entity (« Personnes »), or every
 * other link to an organisation of its graph, whatever its status (« Détention et contrôle »): a
 * link removed or discarded comes back as it was.
 */
async function linksOf(db: Database | Tx, subject: string, orgs: string[], card: Card) {
  if (card === 'people')
    return db
      .select()
      .from(t.relationship)
      .where(
        and(
          eq(t.relationship.toOrganisationId, subject),
          inArray(t.relationship.type, [...POWER_TYPES]),
        ),
      )
  if (card !== 'ownership' || orgs.length === 0) return []
  return db
    .select()
    .from(t.relationship)
    .where(
      and(
        inArray(t.relationship.toOrganisationId, orgs),
        notInArray(t.relationship.type, [...POWER_TYPES, 'manages']),
      ),
    )
}

/** The pieces of the section: its items', its people's, its rule's. */
async function documentsOf(
  db: Database | Tx,
  file: FileRef,
  card: Card,
  documentIds: (string | null)[],
  personIds: string[],
) {
  const ids = [...new Set(documentIds.filter((d): d is string => !!d))]
  const byPerson =
    card === 'people' && personIds.length > 0
      ? and(
          inArray(t.document.personId, personIds),
          or(eq(t.document.holderId, file.holderId), eq(t.document.investorFileId, file.id)),
        )
      : undefined
  if (ids.length === 0 && !byPerson) return []
  const rows = await db
    .select({ id: t.document.id, deletedAt: t.document.deletedAt, personId: t.document.personId })
    .from(t.document)
    .where(
      byPerson && ids.length > 0
        ? or(inArray(t.document.id, ids), byPerson)
        : (byPerson ?? inArray(t.document.id, ids)),
    )
  return rows.map((d) => ({ id: d.id, deletedAt: iso(d.deletedAt), personId: d.personId }))
}

const itemRow = (r: typeof t.requirement.$inferSelect): ItemRow => ({
  id: r.id,
  status: r.status,
  documentId: r.documentId,
  rejectionReason: r.rejectionReason,
  rejectionCode: r.rejectionCode,
  rejectionComment: r.rejectionComment,
  waivedReason: r.waivedReason,
  waiverRequestReason: r.waiverRequestReason,
  dueOn: r.dueOn,
  expiresOn: r.expiresOn,
  decidedBy: r.decidedBy,
  decidedAt: iso(r.decidedAt),
})

const personRow = (p: typeof t.filePerson.$inferSelect): PersonRow => {
  const { createdAt: _c, updatedAt: _u, addedAt, removedAt, ...rest } = p
  return { ...rest, addedAt: iso(addedAt), removedAt: iso(removedAt) }
}

const linkRow = (r: typeof t.relationship.$inferSelect): LinkRow => {
  const { createdAt: _c, validatedAt, declaredAt, modifiedAt, refusedAt, removedAt, ...rest } = r
  return {
    ...rest,
    validatedAt: iso(validatedAt),
    declaredAt: iso(declaredAt),
    modifiedAt: iso(modifiedAt),
    refusedAt: iso(refusedAt),
    removedAt: iso(removedAt),
  }
}

/** The people on the file and their names. */
async function peopleOf(db: Database | Tx, fileId: string) {
  const persons = await db
    .select()
    .from(t.filePerson)
    .where(eq(t.filePerson.investorFileId, fileId))
  const names =
    persons.length > 0
      ? await db
          .select({
            id: t.person.id,
            lastName: t.person.lastName,
            firstNames: t.person.firstNames,
          })
          .from(t.person)
          .where(
            inArray(
              t.person.id,
              persons.map((p) => p.personId),
            ),
          )
      : []
  return { persons, names }
}

/** The card's section on the file, as it stands. */
export async function snapshotOf(
  db: Database | Tx,
  file: FileRef,
  card: Card,
  now: Date,
): Promise<Snapshot> {
  const blocks = await currentBlocks(db, file.id, card)
  const items = await itemsOf(db, file.id, card)
  const { persons, names } =
    card === 'people' ? await peopleOf(db, file.id) : { persons: [], names: [] }
  const subject = await subjectOf(db, file.holderId)
  const orgs =
    subject && card === 'ownership' ? await graphOrganisations(db, subject, now) : subject ? [] : []
  const links = subject ? await linksOf(db, subject, orgs, card) : []
  // The signature rule is written from « Personnes » (`people/rule`, item `signatory_powers`).
  const [rule] =
    card === 'people'
      ? await db
          .select({
            signatureRule: t.holder.signatureRule,
            signatureLimit: t.holder.signatureLimit,
            signatureRulePeople: t.holder.signatureRulePeople,
            signatureRuleDocumentId: t.holder.signatureRuleDocumentId,
            signatureRuleReference: t.holder.signatureRuleReference,
          })
          .from(t.holder)
          .where(eq(t.holder.id, file.holderId))
      : []
  const documents = await documentsOf(
    db,
    file,
    card,
    [...items.map((i) => i.documentId), rule?.signatureRuleDocumentId ?? null],
    persons.map((p) => p.personId),
  )
  return {
    blocks: CARD_BLOCKS[card].map((kind) => ({
      kind,
      id: blocks.find((b) => b.kind === kind)?.id ?? null,
    })),
    items: items.map(itemRow),
    documents,
    persons: persons.map(personRow),
    names,
    links: links.map(linkRow),
    rule: rule ?? null,
  }
}

/** The data of a block version, by id. */
async function blockData(db: Database | Tx, ids: string[]) {
  if (ids.length === 0) return new Map<string, typeof t.fileBlock.$inferSelect>()
  const rows = await db.select().from(t.fileBlock).where(inArray(t.fileBlock.id, ids))
  return new Map(rows.map((r) => [r.id, r]))
}

/** The keys of a block's data that are not a field the team gives. */
const NOT_A_FIELD: readonly string[] = ['documentId', 'source', 'receivedOn', 'readFields']

/** The fields of a block that differ, an answer of `answers` named by its own key. */
export function fieldsOf(before: unknown, after: unknown): string[] {
  const a = (before ?? {}) as Record<string, unknown>
  const b = (after ?? {}) as Record<string, unknown>
  const out: string[] = []
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (NOT_A_FIELD.includes(key) || same(a[key], b[key])) continue
    if (key === 'answers') out.push(...fieldsOf(a[key], b[key]).map((k) => `answers.${k}`))
    // The tax residences: the same countries with another number is « numéro fiscal » (v67 1 e).
    else if (key === 'residences') out.push(sameCountries(a[key], b[key]) ? 'tin' : key)
    else out.push(key)
  }
  return out
}

const countriesOf = (v: unknown) =>
  Array.isArray(v) ? v.map((r) => (r as { country?: unknown } | null)?.country ?? null) : []
const sameCountries = (a: unknown, b: unknown) => same(countriesOf(a), countriesOf(b))

/** What changed in the card's section since `snap`, in the bar's order. */
export async function changesOf(
  db: Database | Tx,
  file: FileRef,
  card: Card,
  snap: Snapshot,
  now: Date,
): Promise<EditChange[]> {
  const out: EditChange[] = []
  const current = await currentBlocks(db, file.id, card)
  const before = await blockData(
    db,
    snap.blocks.flatMap((b) => (b.id ? [b.id] : [])),
  )
  for (const mark of snap.blocks) {
    const now_ = current.find((b) => b.kind === mark.kind) ?? null
    if ((now_?.id ?? null) === mark.id) continue
    const was = mark.id ? (before.get(mark.id) ?? null) : null
    const a = (was?.data ?? {}) as Record<string, unknown>
    const b = (now_?.data ?? {}) as Record<string, unknown>
    const fields = fieldsOf(a, b)
    const newPiece =
      typeof b.documentId === 'string' && b.documentId !== a.documentId ? b.documentId : null
    // A value read on the piece that replaced the former (the RIB's reading, `ribRead`).
    const read: Record<string, unknown> = {}
    if (newPiece && mark.kind === 'bank_details') {
      const [doc] = await db
        .select({ ribRead: t.document.ribRead })
        .from(t.document)
        .where(eq(t.document.id, newPiece))
      // As the account's own proposal reads it (`proposedOf`): an IBAN compacted.
      Object.assign(read, proposedOf(doc?.ribRead) ?? {})
    }
    for (const field of fields)
      out.push({
        kind: 'field',
        block: mark.kind,
        field,
        readOnNew: newPiece !== null && read[field] != null && same(read[field], b[field]),
      })
    if (fields.length === 0 && newPiece) out.push({ kind: 'block_piece', block: mark.kind })
  }
  const items = await itemsOf(db, file.id, card)
  for (const item of items) {
    const was = snap.items.find((i) => i.id === item.id)
    if (was && was.documentId !== item.documentId && item.documentId)
      out.push({ kind: 'item', itemKind: item.kind })
  }
  if (card === 'people') {
    const { persons, names } = await peopleOf(db, file.id)
    const nameOf = (personId: string) => {
      const n = names.find((x) => x.id === personId)
      return n ? `${n.firstNames} ${n.lastName}`.trim() : ''
    }
    for (const p of persons) {
      const was = snap.persons.find((x) => x.id === p.id)
      const row = personRow(p)
      const removed = !!p.removedAt && !was?.removedAt
      const wasName = snap.names.find((x) => x.id === p.personId)
      const name = names.find((x) => x.id === p.personId)
      if (!was) out.push({ kind: 'person', how: 'added', name: nameOf(p.personId) })
      else if (removed) out.push({ kind: 'person', how: 'removed', name: nameOf(p.personId) })
      else if (!same(row, was) || (was.addedAt && !same(name, wasName)))
        out.push({ kind: 'person', how: 'changed', name: nameOf(p.personId) })
    }
    const documents = await documentsOf(
      db,
      file,
      card,
      items.map((i) => i.documentId),
      persons.map((p) => p.personId),
    )
    // A person's piece filed or withdrawn shows on its person; one not yet named shows alone.
    const named = new Set(out.flatMap((c) => (c.kind === 'person' ? [c.name] : [])))
    for (const d of documents) {
      const was = snap.documents.find((x) => x.id === d.id)
      if (was ? was.deletedAt === d.deletedAt : !!d.deletedAt) continue
      const p = persons.find((x) => x.personId === d.personId)
      const name = p ? nameOf(p.personId) : ''
      if (p && !named.has(name)) {
        named.add(name)
        out.push({ kind: 'person', how: 'piece', name })
      }
    }
  }
  const subject = await subjectOf(db, file.holderId)
  if (subject && (card === 'people' || card === 'ownership')) {
    const orgs = card === 'ownership' ? await editOrganisations(db, subject, snap, now) : []
    const links = await linksOf(db, subject, orgs, card)
    // What the team did, as a cancel would put it back: never another's link or 1vest's decision.
    const moved: { row: LinkRow; how: 'added' | 'removed' | 'changed' | 'piece' }[] = []
    for (const l of links) {
      const was = snap.links.find((x) => x.id === l.id)
      const row = linkRow(l)
      if (!was) {
        if (teamsOwn(l)) moved.push({ row, how: l.removedAt ? 'removed' : 'added' })
        continue
      }
      if (same(row, was) || !undecidedSince(l, was)) continue
      const { sourceDocumentId: a, ...restNow } = row
      const { sourceDocumentId: b, ...restWas } = was
      const how =
        !was.removedAt && row.removedAt
          ? 'removed'
          : a !== b && same(restNow, restWas)
            ? 'piece'
            : 'changed'
      moved.push({ row, how })
    }
    for (const was of snap.links)
      if (!links.some((l) => l.id === was.id)) moved.push({ row: was, how: 'removed' })
    // An added link withdrawn in the same change is no change.
    const kept = moved.filter(
      (m) => !(m.how === 'removed' && !snap.links.some((x) => x.id === m.row.id)),
    )
    const names = await partyNames(
      db,
      kept.map((m) => m.row),
    )
    const nameOf = (r: LinkRow) => names.get(r.fromPersonId ?? r.fromOrganisationId ?? '') ?? ''
    if (card === 'ownership')
      for (const m of kept) out.push({ kind: 'link', how: m.how, name: nameOf(m.row) })
    if (card === 'people') {
      // A person added or removed says it whole; another's powers are named once.
      const said = new Set(
        out.flatMap((c) =>
          c.kind === 'person' && (c.how === 'added' || c.how === 'removed') ? [c.name] : [],
        ),
      )
      for (const m of kept) {
        const name = nameOf(m.row)
        if (said.has(name)) continue
        said.add(name)
        out.push({ kind: 'powers', name })
      }
    }
  }
  if (card === 'people' && snap.rule) {
    const [rule] = await db
      .select({
        signatureRule: t.holder.signatureRule,
        signatureLimit: t.holder.signatureLimit,
        signatureRulePeople: t.holder.signatureRulePeople,
        signatureRuleDocumentId: t.holder.signatureRuleDocumentId,
        signatureRuleReference: t.holder.signatureRuleReference,
      })
      .from(t.holder)
      .where(eq(t.holder.id, file.holderId))
    if (!same(rule, snap.rule)) out.push({ kind: 'rule' })
  }
  return out
}

/** The names of who holds or controls the links: a person's names, an organisation's own. */
async function partyNames(db: Database | Tx, rows: LinkRow[]) {
  const people = [...new Set(rows.flatMap((r) => (r.fromPersonId ? [r.fromPersonId] : [])))]
  const orgs = [
    ...new Set(
      rows.flatMap((r) => (!r.fromPersonId && r.fromOrganisationId ? [r.fromOrganisationId] : [])),
    ),
  ]
  const out = new Map<string, string>()
  if (people.length > 0)
    for (const p of await db
      .select({ id: t.person.id, firstNames: t.person.firstNames, lastName: t.person.lastName })
      .from(t.person)
      .where(inArray(t.person.id, people)))
      out.set(p.id, `${p.firstNames} ${p.lastName}`.trim())
  if (orgs.length > 0)
    for (const o of await db
      .select({ id: t.organisation.id, name: t.organisation.legalName })
      .from(t.organisation)
      .where(inArray(t.organisation.id, orgs)))
      out.set(o.id, o.name)
  return out
}

/** The organisations an ownership edit touches: the graph's then and now. */
async function editOrganisations(db: Database | Tx, subject: string, snap: Snapshot, now: Date) {
  const ids = new Set(await graphOrganisations(db, subject, now))
  for (const l of snap.links) {
    if (l.toOrganisationId) ids.add(l.toOrganisationId)
    if (l.fromOrganisationId) ids.add(l.fromOrganisationId)
  }
  return ownOrganisations(db, subject, [...ids])
}

/**
 * « Annuler la modification »: the card's section back as `snap` kept it. A block goes back as a
 * new version with its former content (or goes, if the edit first gave it); items, pieces, people,
 * names, links and the rule take their former values; a person or a link the edit added goes.
 */
export async function restoreSnapshot(
  tx: Tx,
  w: Writer,
  file: FileRef,
  card: Card,
  snap: Snapshot,
  startedAt: Date,
) {
  const current = await currentBlocks(tx, file.id, card)
  const former = await blockData(
    tx,
    snap.blocks.flatMap((b) => (b.id ? [b.id] : [])),
  )
  for (const mark of snap.blocks) {
    const now = current.filter((b) => b.kind === mark.kind)
    if (now.length === 1 && now[0]?.id === mark.id) continue
    if (now.length > 0)
      await tx
        .update(t.fileBlock)
        .set({ supersededAt: w.now })
        .where(
          inArray(
            t.fileBlock.id,
            now.map((b) => b.id),
          ),
        )
    const was = mark.id ? former.get(mark.id) : undefined
    if (!was) continue
    const [top] = await tx
      .select({ version: max(t.fileBlock.version) })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, mark.kind)))
    await tx.insert(t.fileBlock).values({
      investorFileId: was.investorFileId,
      kind: was.kind,
      version: (top?.version ?? was.version) + 1,
      data: was.data,
      validUntil: was.validUntil,
      status: was.status,
      source: was.source,
      enteredBy: was.enteredBy,
      confirmedByHolderAt: was.confirmedByHolderAt,
      validatedBy: was.validatedBy,
      validatedAt: was.validatedAt,
      // Its own date: the section reads what was given then, not a save of today.
      createdAt: was.createdAt,
    })
    // A fund's type goes back with the identity, and the declaration compliance reads with it
    // (#1298): never an organisation declared an AIF by a type the cancel took back.
    const data = was.data as { entityKind?: string; fundType?: 'aif' | 'ucits' | 'other' } | null
    if (mark.kind === 'identity' && data?.entityKind === 'investment_fund')
      await declareFundStatus(tx, w, file.holderId, data.fundType ?? null)
  }
  const items = await itemsOf(tx, file.id, card)
  for (const was of snap.items) {
    const now = items.find((i) => i.id === was.id)
    if (!now || same(itemRow(now), was)) continue
    // 1vest's decision taken since stays (« Modifier » reopened the item undecided).
    if (now.decidedBy && iso(now.decidedAt) !== was.decidedAt) continue
    // So does a piece the staff filed on the item meanwhile: the item keeps it.
    if (now.documentId && now.documentId !== was.documentId) {
      const [by] = await tx
        .select({ audience: t.appUser.audience })
        .from(t.document)
        .innerJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
        .where(eq(t.document.id, now.documentId))
      if (by && by.audience !== 'investor') continue
    }
    // The piece the team filed during the change goes with it (« les documents déposés sont
    // effacés », 4 f); one the staff filed stays.
    if (now.documentId && now.documentId !== was.documentId)
      await tx
        .update(t.document)
        .set({ deletedAt: w.now })
        .where(
          and(
            eq(t.document.id, now.documentId),
            gte(t.document.createdAt, startedAt),
            isNull(t.document.deletedAt),
            inArray(
              t.document.uploadedBy,
              tx
                .select({ id: t.appUser.id })
                .from(t.appUser)
                .where(eq(t.appUser.audience, 'investor')),
            ),
          ),
        )
    await tx
      .update(t.requirement)
      .set({
        status: was.status,
        documentId: was.documentId,
        rejectionReason: was.rejectionReason,
        rejectionCode: was.rejectionCode,
        rejectionComment: was.rejectionComment,
        waivedReason: was.waivedReason,
        waiverRequestReason: was.waiverRequestReason,
        dueOn: was.dueOn,
        expiresOn: was.expiresOn,
        decidedBy: was.decidedBy,
        decidedAt: date(was.decidedAt),
        updatedAt: w.now,
      })
      .where(eq(t.requirement.id, was.id))
  }
  // A piece the staff withdrew during the change stays withdrawn (BO-70): only the team's own
  // gestures are put back.
  const withdrawnByStaff = new Set(
    snap.documents.length > 0
      ? (
          await tx
            .select({ id: t.timelineEvent.subjectId })
            .from(t.timelineEvent)
            .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
            .where(
              and(
                eq(t.timelineEvent.action, 'document.deleted'),
                inArray(
                  t.timelineEvent.subjectId,
                  snap.documents.map((d) => d.id),
                ),
                gte(t.timelineEvent.occurredAt, startedAt),
                ne(t.appUser.audience, 'investor'),
              ),
            )
        ).map((r) => r.id)
      : [],
  )
  for (const was of snap.documents) {
    if (withdrawnByStaff.has(was.id)) continue
    await tx
      .update(t.document)
      .set({ deletedAt: date(was.deletedAt), personId: was.personId })
      .where(eq(t.document.id, was.id))
  }
  if (card === 'people') {
    const { persons } = await peopleOf(tx, file.id)
    const added = persons.filter((p) => !snap.persons.some((x) => x.id === p.id))
    if (added.length > 0)
      await tx.delete(t.filePerson).where(
        inArray(
          t.filePerson.id,
          added.map((p) => p.id),
        ),
      )
    for (const was of snap.persons) {
      const now = persons.find((p) => p.id === was.id)
      if (!now || same(personRow(now), was)) continue
      await tx
        .update(t.filePerson)
        .set({
          identity: was.identity,
          idDocument: was.idDocument,
          publicFunction: was.publicFunction,
          address: was.address,
          entityFunction: was.entityFunction,
          contact: was.contact,
          sources: was.sources,
          addedBy: was.addedBy,
          addedAt: date(was.addedAt),
          removedAt: date(was.removedAt),
          roles: was.roles,
          updatedAt: w.now,
        })
        .where(eq(t.filePerson.id, was.id))
    }
    // A name is the team's to put back only on a person it added (`savePersonCard`, point 9): any
    // other's is the register's or the graph's, on a row other files share.
    const ownNames = new Set(snap.persons.flatMap((p) => (p.addedAt ? [p.personId] : [])))
    for (const was of snap.names) {
      if (!ownNames.has(was.id)) continue
      await tx
        .update(t.person)
        .set({ lastName: was.lastName, firstNames: was.firstNames })
        .where(eq(t.person.id, was.id))
    }
    // A person's piece the team filed during the change goes with it, as « Retirer » would.
    const personIds = persons.map((p) => p.personId)
    if (personIds.length > 0) {
      const filed = await tx
        .select({ id: t.document.id })
        .from(t.document)
        .innerJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
        .where(
          and(
            inArray(t.document.personId, personIds),
            or(eq(t.document.holderId, file.holderId), eq(t.document.investorFileId, file.id)),
            isNull(t.document.deletedAt),
            gte(t.document.createdAt, startedAt),
            eq(t.appUser.audience, 'investor'),
          ),
        )
      const kept = new Set(snap.documents.map((d) => d.id))
      const gone = filed.map((d) => d.id).filter((id) => !kept.has(id))
      if (gone.length > 0)
        await tx.update(t.document).set({ deletedAt: w.now }).where(inArray(t.document.id, gone))
    }
  }
  const subject = await subjectOf(tx, file.holderId)
  if (subject && (card === 'people' || card === 'ownership')) {
    const orgs = card === 'ownership' ? await editOrganisations(tx, subject, snap, w.now) : []
    const links = await linksOf(tx, subject, orgs, card)
    const added = links.filter(
      (l) => !snap.links.some((x) => x.id === l.id) && l.createdAt >= startedAt && teamsOwn(l),
    )
    if (added.length > 0)
      await tx.delete(t.relationship).where(
        inArray(
          t.relationship.id,
          added.map((l) => l.id),
        ),
      )
    for (const was of snap.links) {
      const now = links.find((l) => l.id === was.id)
      if (now && (same(linkRow(now), was) || !undecidedSince(now, was))) continue
      await tx
        .update(t.relationship)
        .set({
          fromPersonId: was.fromPersonId,
          fromOrganisationId: was.fromOrganisationId,
          toOrganisationId: was.toOrganisationId,
          toFundId: was.toFundId,
          type: was.type,
          percentageBp: was.percentageBp,
          startsOn: was.startsOn,
          endsOn: was.endsOn,
          sourceDocumentId: was.sourceDocumentId,
          sourcePage: was.sourcePage,
          status: was.status,
          proposedBy: was.proposedBy,
          validatedBy: was.validatedBy,
          validatedAt: date(was.validatedAt),
          declaredBy: was.declaredBy,
          declaredAt: date(was.declaredAt),
          modifiedAt: date(was.modifiedAt),
          refusedBy: was.refusedBy,
          refusedAt: date(was.refusedAt),
          refusedReason: was.refusedReason,
          removedAt: date(was.removedAt),
        })
        .where(eq(t.relationship.id, was.id))
    }
  }
  if (card === 'people' && snap.rule)
    await tx
      .update(t.holder)
      .set({ ...snap.rule, updatedAt: w.now })
      .where(eq(t.holder.id, file.holderId))
}

/** An edit of the file's update, as the cards read it. */
export type Edit = {
  id: string
  card: Card
  startedBy: string
  startedAt: Date
  snapshot: Snapshot
  closedBy: string | null
  closedAt: Date | null
  outcome: 'saved' | 'cancelled' | null
}

/** The file's edits opened since `since` (its update's opening), oldest first. */
export async function editsOf(db: Database | Tx, fileId: string, since: Date): Promise<Edit[]> {
  const rows = await db
    .select()
    .from(t.entityUpdateEdit)
    .where(
      and(eq(t.entityUpdateEdit.investorFileId, fileId), gte(t.entityUpdateEdit.startedAt, since)),
    )
    .orderBy(t.entityUpdateEdit.startedAt)
  return rows.map((r) => ({
    id: r.id,
    card: r.card as Card,
    startedBy: r.startedBy,
    startedAt: r.startedAt,
    snapshot: r.snapshot as unknown as Snapshot,
    closedBy: r.closedBy,
    closedAt: r.closedAt,
    outcome: r.outcome as Edit['outcome'],
  }))
}

/**
 * « Modifier » on a section 1vest accepted: its accepted items reopen undecided (`received`, the
 * piece kept), so the section's own gates let the team change it; the snapshot keeps the decision
 * for « Annuler la modification ».
 */
export async function reopenItems(tx: Tx, w: Writer, file: FileRef, card: Card) {
  const ids = (await itemsOf(tx, file.id, card))
    .filter((i) => i.status === 'accepted')
    .map((i) => i.id)
  if (ids.length === 0) return
  await tx
    .update(t.requirement)
    .set({ status: 'received', decidedBy: null, decidedAt: null, updatedAt: w.now })
    .where(inArray(t.requirement.id, ids))
}

/**
 * « Enregistrer »: an item the change reopened and left with its accepted piece takes 1vest's
 * decision back, when only fields of a block changed; one whose piece changed, or any item of a
 * section whose people, links or rule changed, stays to review with the update.
 */
export async function reacceptItems(
  tx: Tx,
  w: Writer,
  file: FileRef,
  card: Card,
  snap: Snapshot,
  changes: readonly EditChange[],
) {
  // A person, a link or the rule changed: the section's items are reviewed again whole (one item
  // holds all the people's pieces, the chart answers for the graph).
  if (
    changes.some(
      (c) => c.kind === 'person' || c.kind === 'powers' || c.kind === 'link' || c.kind === 'rule',
    )
  )
    return
  const items = await itemsOf(tx, file.id, card)
  for (const was of snap.items) {
    const now = items.find((i) => i.id === was.id)
    if (
      was.status !== 'accepted' ||
      !now ||
      now.status !== 'received' ||
      now.decidedBy ||
      now.documentId !== was.documentId
    )
      continue
    await tx
      .update(t.requirement)
      .set({
        status: 'accepted',
        decidedBy: was.decidedBy,
        decidedAt: date(was.decidedAt),
        updatedAt: w.now,
      })
      .where(eq(t.requirement.id, was.id))
  }
}

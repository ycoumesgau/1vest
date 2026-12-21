import { and, eq, inArray, isNull, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { AID_CATEGORIES } from '../documents/service'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  otherCompany,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { checkRegistry, fileFacts, spendLookup } from './registry-check'

/**
 * What « Aider le client » keeps as a draft (D2 v184 `PAR-26-aide`, 18 f: « Même fenêtre dans les
 * trois volets »): the identity piece's drawer, the fiscal residence's.
 */
export const AID_KINDS = ['identity', 'residence'] as const
export type AidKind = (typeof AID_KINDS)[number]
/** The drawers whose « Envoyer » saves a block of the file (the identity's). */
export const AID_BLOCK_KINDS = ['identity'] as const
/** A draft is what a drawer holds (a few fields and pieces' ids), never a document. */
export const AID_DRAFT_MAX_BYTES = 16_384

export type AidDraft = {
  kind: AidKind
  data: Record<string, unknown>
  savedAt: string
  savedBy: { me: boolean }
}

const isKind = (kind: string): kind is AidKind => (AID_KINDS as readonly string[]).includes(kind)

/**
 * The adviser's right on the file's drawer: theirs, `file.fill` on the file. A holder, a staff
 * member or another firm finds nothing (404) or may not (403).
 */
async function mayDraft(
  db: Database,
  w: Pick<Writer, 'rights'>,
  fileId: string,
  kind: string,
): Promise<Outcome<{ kind: AidKind; holderId: string }>> {
  if (w.rights.audience !== 'partner') return notFound()
  if (!isKind(kind)) return notFound()
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  return file ? ok({ kind, holderId: file.holderId }) : notFound()
}

const shown = (row: typeof t.aidDraft.$inferSelect, userId: string): AidDraft => ({
  kind: row.kind as AidKind,
  data: row.data,
  savedAt: row.savedAt.toISOString(),
  savedBy: { me: row.savedBy === userId },
})

/** `GET …/files/{id}/aid-draft/{kind}`: the draft saved for the file's drawer, or 404. */
export async function getAidDraft(
  db: Database,
  w: Pick<Writer, 'rights'>,
  fileId: string,
  kind: string,
): Promise<Outcome<AidDraft>> {
  const may = await mayDraft(db, w, fileId, kind)
  if (!may.ok) return may
  const [row] = await db
    .select()
    .from(t.aidDraft)
    .where(and(eq(t.aidDraft.investorFileId, fileId), eq(t.aidDraft.kind, may.value.kind)))
  return row ? ok(shown(row, w.rights.userId)) : notFound()
}

/**
 * `PUT …/files/{id}/aid-draft/{kind}` `{ data }` (« Enregistrer », 18 f): the drawer as it stands,
 * kept for the adviser; the holder reads nothing of it, and the file is not touched.
 */
export async function saveAidDraft(
  db: Database,
  w: Writer,
  fileId: string,
  kind: string,
  data: unknown,
): Promise<Outcome<AidDraft>> {
  const may = await mayDraft(db, w, fileId, kind)
  if (!may.ok) return may
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return invalid({ data: 'object' })
  }
  if (Buffer.byteLength(JSON.stringify(data)) > AID_DRAFT_MAX_BYTES) {
    return invalid({ data: 'too_long' })
  }
  // A company's new extract (D2 v216 `PAR-26-kbis` 1 b): another company's number is refused
  // here too, not only by the disabled button, before anything is kept.
  const extract = (data as { company?: { extract?: Record<string, unknown> } }).company?.extract
  if (may.value.kind === 'identity' && extract && typeof extract.registrationNumber === 'string') {
    const facts = await fileFacts(db, fileId, w.now)
    if (facts && facts.type !== 'person') {
      const refused = await atomically(db, async (tx) => {
        const no = await spendLookup(
          tx,
          w,
          { id: fileId, holderId: facts.holderId, registrationNumber: facts.registrationNumber },
          extract.registrationNumber as string,
        )
        return no ?? ok(null)
      })
      if (!refused.ok) return refused
      const note = await checkRegistry(
        db,
        facts,
        { legalName: null, president: null, registrationNumber: extract.registrationNumber },
        w.now,
      )
      const other = note.lines.find((l) => l.kind === 'other_company')
      if (other?.kind === 'other_company') return otherCompany(other.read, other.company)
    }
  }
  return atomically(db, async (tx) => {
    const [row] = await tx
      .insert(t.aidDraft)
      .values({
        investorFileId: fileId,
        kind: may.value.kind,
        data: data as Record<string, unknown>,
        savedBy: w.rights.userId,
        savedAt: w.now,
      })
      .onConflictDoUpdate({
        target: [t.aidDraft.investorFileId, t.aidDraft.kind],
        set: { data: data as Record<string, unknown>, savedBy: w.rights.userId, savedAt: w.now },
      })
      .returning()
    // The staff's line, naming the drawer, never what it holds.
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: may.value.holderId,
      action: 'file.aid_draft_saved',
      after: { kind: may.value.kind },
      staffOnly: true,
    })
    return ok(shown(row as typeof t.aidDraft.$inferSelect, w.rights.userId))
  })
}

/** `DELETE …/files/{id}/aid-draft/{kind}` (« Ne pas enregistrer »): the draft gone, if any. */
export async function dropAidDraft(
  db: Database,
  w: Writer,
  fileId: string,
  kind: string,
): Promise<Outcome<{ dropped: boolean }>> {
  const may = await mayDraft(db, w, fileId, kind)
  if (!may.ok) return may
  return atomically(db, async (tx) => {
    const gone = await tx
      .delete(t.aidDraft)
      .where(and(eq(t.aidDraft.investorFileId, fileId), eq(t.aidDraft.kind, may.value.kind)))
      .returning({ kind: t.aidDraft.kind })
    if (gone.length > 0) {
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: fileId,
        holderId: may.value.holderId,
        action: 'file.aid_draft_dropped',
        after: { kind: may.value.kind },
        staffOnly: true,
      })
    }
    return ok({ dropped: gone.length > 0 })
  })
}

/**
 * The pieces' ids a draft names: a value `{ documentId }` at any depth (a person's `front`,
 * `back`; a company's `company.extract`), what a drawer kept.
 */
const piecesOf = (data: unknown): string[] => {
  if (typeof data !== 'object' || data === null) return []
  const id = (data as { documentId?: unknown }).documentId
  return [
    ...(typeof id === 'string' ? [id] : []),
    ...Object.values(data as Record<string, unknown>).flatMap(piecesOf),
  ]
}

/**
 * The file sent to its holder: its drafts are spent (D2 v184, « Envoyer »), and the pieces
 * dropped in a drawer that the sending leaves unsent go with them: those a draft held, and those
 * the sender dropped. The block saved before names those that join the file, published by then.
 * The fiscal residence's proof joined (19 c) spends its own drawer only (`kinds`, `categories`).
 */
export async function spendAidDrafts(
  tx: Tx,
  w: Writer,
  fileId: string,
  kinds: readonly AidKind[] = AID_KINDS,
  categories: readonly string[] = AID_CATEGORIES,
) {
  const drafts = await tx
    .delete(t.aidDraft)
    .where(and(eq(t.aidDraft.investorFileId, fileId), inArray(t.aidDraft.kind, [...kinds])))
    .returning({ data: t.aidDraft.data })
  const held = drafts.flatMap((d) => piecesOf(d.data)).filter((id) => UUID.test(id))
  const mine = w.rights.audience === 'partner' ? [eq(t.document.uploadedBy, w.rights.userId)] : []
  const whose = [...(held.length > 0 ? [inArray(t.document.id, held)] : []), ...mine]
  if (whose.length === 0) return
  const gone = await tx
    .update(t.document)
    .set({ deletedAt: w.now })
    .where(
      and(
        eq(t.document.investorFileId, fileId),
        eq(t.document.visibility, 'staff_only'),
        isNull(t.document.publishedAt),
        isNull(t.document.deletedAt),
        inArray(t.document.category, [...categories]),
        or(...whose),
      ),
    )
    .returning({ id: t.document.id, holderId: t.document.holderId })
  for (const doc of gone) {
    await record(tx, w, {
      subjectType: 'document',
      subjectId: doc.id,
      holderId: doc.holderId,
      action: 'document.deleted',
      after: { withdrawnBy: 'sending', investorFileId: fileId, unsent: true },
      staffOnly: true,
    })
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

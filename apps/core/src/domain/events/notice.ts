import { createHash, randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { pageCountOf } from '../documents/pages'
import { checkUpload, MAX_UPLOAD_BYTES, type Storage } from '../documents/storage'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'

/**
 * BO-82 « Déposer un document » (D3 v145 `BO-82-annonce`, `-confirmation`): the notice or the
 * convocation of an event, a PDF the middle office deposits, filed as a generic document of the
 * fund for the staff alone (`staff_only`, unpublished), so that the announcement or the
 * confirmation may name it (`noticeRefusal`); naming it gives it to the fund's holders
 * (`publishNotice`: `fund_holders`, published). Two steps, as every upload: a signed URL under
 * the fund's key, then `core` reads the bytes, checks them and files them.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A notice is a PDF (« PDF, 180 Ko »). */
const NOTICE_TYPE = 'application/pdf'
/** The category of an event's notice among the fund's documents. */
export const NOTICE_CATEGORY = 'event_notice'
const TITLE_MAX = 200

const keyPrefix = (fundId: string) => `funds/${fundId}/notices/`

async function mayDeposit(db: Database, w: Writer, fundId: string) {
  const decision = await authorize(db, w.rights, 'fund_event.manage', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (!UUID.test(fundId)) return invalid({ fundId: 'unknown' })
  const [fund] = await db.select({ id: t.fund.id }).from(t.fund).where(eq(t.fund.id, fundId))
  return fund ? null : invalid({ fundId: 'unknown' })
}

/** Step 1: a signed upload URL under the fund's key; it spends the day's share of uploads. */
export async function prepareNotice(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { fundId: string; mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const refusal = await mayDeposit(db, w, input.fundId)
  if (refusal) return refusal
  if (input.mimeType !== NOTICE_TYPE) return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: input.fundId,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes },
      staffOnly: true,
    })
    return ok(`${keyPrefix(input.fundId)}${randomUUID()}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/**
 * Step 2: the bytes are under the fund's key; `core` checks their type, size and magic bytes,
 * fingerprints them and files the notice, with its timeline row, in one transaction.
 */
export async function fileEventNotice(
  db: Database,
  w: Writer,
  storage: Storage,
  input: { fundId: string; shareClassId?: string | null; key: string; title: string },
): Promise<Outcome<{ id: string; title: string; sizeBytes: number; pageCount: number | null }>> {
  const refusal = await mayDeposit(db, w, input.fundId)
  if (refusal) return refusal
  const prefix = keyPrefix(input.fundId)
  const key = typeof input.key === 'string' ? input.key : ''
  const documentId = key.slice(prefix.length)
  if (!key.startsWith(prefix) || !UUID.test(documentId)) return invalid({ key: 'not_this_funds' })
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  if (!title) return invalid({ title: 'required' })
  if (title.length > TITLE_MAX) return invalid({ title: 'too_long' })
  const shareClassId = input.shareClassId ?? null
  if (shareClassId !== null) {
    if (!UUID.test(shareClassId)) return invalid({ shareClassId: 'unknown' })
    const [c] = await db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.id, shareClassId), eq(t.shareClass.fundId, input.fundId)))
    if (!c) return invalid({ shareClassId: 'unknown' })
  }
  const [already] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(eq(t.document.id, documentId))
  if (already) return invalid({ key: 'already_filed' })
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, NOTICE_TYPE)
  if (check !== 'ok') return invalid({ file: check })
  const pageCount = pageCountOf(bytes, NOTICE_TYPE)
  return atomically(db, async (tx) => {
    // Filed for the staff, unpublished: the holders read it once an event names it
    // (`announceEvent`, `confirmEvent`), never a notice deposited and then left. The fund's
    // documents and their download follow the visibility, not the publication. Two filings of one key: the
    // second finds the row and is refused, not a failure of the database.
    const inserted = await tx
      .insert(t.document)
      .values({
        id: documentId,
        class: 'generic',
        category: NOTICE_CATEGORY,
        title,
        fundId: input.fundId,
        shareClassId,
        language: 'fr',
        visibility: 'staff_only',
        storageKey: key,
        mimeType: NOTICE_TYPE,
        sizeBytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        pageCount,
        source: 'in_app',
        uploadedBy: w.rights.userId,
        publishedAt: null,
        createdAt: w.now,
      })
      .onConflictDoNothing({ target: t.document.id })
      .returning({ id: t.document.id })
    if (inserted.length === 0) return invalid({ key: 'already_filed' })
    await record(tx, w, {
      subjectType: 'document',
      subjectId: documentId,
      action: 'document.added',
      after: { category: NOTICE_CATEGORY, fundId: input.fundId },
      staffOnly: true,
    })
    return ok({ id: documentId, title, sizeBytes: bytes.length, pageCount })
  })
}

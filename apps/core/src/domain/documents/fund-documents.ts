import { createHash, randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Writer } from '../write'
import { pageCountOf } from './pages'
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES, type Storage } from './storage'

/**
 * A fund's generic document filed by the back office (#583, the core track's answer of
 * 2 December 2026): BO-61's KID of a class it adds and its video's poster, BO-62's source of a
 * NAV, and later BO-70's single upload. Attached to the fund, and to one of its classes when
 * given; never to a holder. The right is `fund.manage` on `house` (middle office and
 * administrator); `document.upload` stays on holders and subscriptions.
 */
export type FundAttachment = { fundId: string; shareClassId?: string | null }

/** What a fund's document may be: the seed's kinds, a NAV's publication, the video's poster. */
export const FUND_DOCUMENT_CATEGORIES = [
  'kid',
  'regulation',
  'annual_report',
  'periodic_report',
  'nav_statement',
  'video_poster',
] as const
export type FundDocumentCategory = (typeof FUND_DOCUMENT_CATEGORIES)[number]
/** Shown to the fund's holders and their advisers only (foundations 10), as the seed files them. */
const FOR_HOLDERS: readonly string[] = ['annual_report', 'periodic_report']
/**
 * Never shown outside the back office: a NAV's source and the video's poster are the staff's
 * evidence, not the fund's documents (no portal lists them).
 */
const STAFF_ONLY: readonly string[] = ['nav_statement', 'video_poster']
/** The poster is an image (#585); every other fund document a PDF. */
export const POSTER_CATEGORY = 'video_poster'
const POSTER_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
/** A WebP: `RIFF`, its length, then `WEBP` (the holder's uploads take no WebP). */
const isWebp = (b: Buffer) =>
  b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'
const TITLE_MAX = 200
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const keyPrefix = (fundId: string) => `funds/${fundId}/`

/** The fund, and its class when given, are there and the session may manage them. */
async function mayFile(
  db: Database,
  w: Writer,
  a: FundAttachment,
): Promise<Outcome<{ classStatus: string | null }>> {
  if (w.rights.audience !== 'backoffice') return notFound()
  if (!(await authorize(db, w.rights, 'fund.manage', { kind: 'house' })).allowed) return notFound()
  if (!UUID.test(a.fundId)) return notFound()
  const [fund] = await db.select({ id: t.fund.id }).from(t.fund).where(eq(t.fund.id, a.fundId))
  if (!fund) return notFound()
  if (a.shareClassId == null) return ok({ classStatus: null })
  if (!UUID.test(a.shareClassId)) return invalid({ shareClassId: 'not_the_funds' })
  const [cls] = await db
    .select({ status: t.shareClass.status })
    .from(t.shareClass)
    .where(and(eq(t.shareClass.id, a.shareClassId), eq(t.shareClass.fundId, a.fundId)))
  return cls ? ok({ classStatus: cls.status }) : invalid({ shareClassId: 'not_the_funds' })
}

/** Step 1: a signed upload URL for a key under the fund, counted in the day's `uploads`. */
export async function prepareFundUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: FundAttachment & { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const allowed = await mayFile(db, w, input)
  if (!allowed.ok) return allowed
  if (!(input.mimeType in ACCEPTED_TYPES) && input.mimeType !== 'image/webp') {
    return invalid({ mimeType: 'not_accepted' })
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  // As every upload (#160, point 4): the signed URL spends the day's share, under the lock.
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

export type FundRegisterInput = FundAttachment & {
  key?: unknown
  category?: unknown
  title?: unknown
  mimeType?: unknown
  periodEnd?: unknown
  language?: unknown
}

/** The type the bytes are, checked by their first bytes, for the category's types only. */
function checkFundFile(
  bytes: Buffer,
  mimeType: string,
  category: string,
): 'ok' | 'type' | 'size' | 'content' {
  const types: readonly string[] = category === POSTER_CATEGORY ? POSTER_TYPES : ['application/pdf']
  if (!types.includes(mimeType)) return 'type'
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) return 'size'
  if (mimeType === 'image/webp') return isWebp(bytes) ? 'ok' : 'content'
  const magic = ACCEPTED_TYPES[mimeType as keyof typeof ACCEPTED_TYPES]
  return magic.every((b, i) => bytes[i] === b) ? 'ok' : 'content'
}

/**
 * Step 2: the bytes are in the bucket; `core` checks them and files the fund's document, with
 * its line on the fund. A draft class's document, a KID filed with no class (it waits for the
 * class BO-61 adds), a NAV's source and the poster stay the staff's (`staff_only`, unpublished);
 * a KID turns `catalogue` with its class's publication, in the same write (`publishShareClass`).
 * Any other is `catalogue`, or `fund_holders` for a report (foundations 10). A poster carries
 * its size in pixels on its line (D3 v145 « 1 920 × 1 080 px »).
 */
export async function registerFundUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  input: FundRegisterInput,
): Promise<Outcome<typeof t.document.$inferSelect>> {
  const allowed = await mayFile(db, w, input)
  if (!allowed.ok) return allowed
  const key = typeof input.key === 'string' ? input.key : ''
  const documentId = key.slice(keyPrefix(input.fundId).length)
  if (!key.startsWith(keyPrefix(input.fundId)) || !UUID.test(documentId)) {
    return invalid({ key: 'not_this_funds' })
  }
  const category = typeof input.category === 'string' ? input.category : ''
  if (!(FUND_DOCUMENT_CATEGORIES as readonly string[]).includes(category)) {
    return invalid({ category: 'unknown' })
  }
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  if (!title) return invalid({ title: 'required' })
  if (title.length > TITLE_MAX) return invalid({ title: 'too_long' })
  const periodEnd = input.periodEnd ?? null
  if (
    periodEnd !== null &&
    !(typeof periodEnd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(periodEnd))
  ) {
    return invalid({ periodEnd: 'invalid' })
  }
  const language = input.language ?? 'fr'
  if (language !== 'fr' && language !== 'en') return invalid({ language: 'invalid' })
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkFundFile(bytes, mimeType, category)
  if (check !== 'ok') return invalid({ file: check })
  const size = category === POSTER_CATEGORY ? imageSize(bytes) : null
  const visibility =
    allowed.value.classStatus === 'draft' ||
    STAFF_ONLY.includes(category) ||
    (category === 'kid' && input.shareClassId == null)
      ? 'staff_only'
      : FOR_HOLDERS.includes(category)
        ? 'fund_holders'
        : 'catalogue'
  return atomically(db, async (tx) => {
    const [taken] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    if (taken) return wrongStatus('registered')
    const [doc] = await tx
      .insert(t.document)
      .values({
        id: documentId,
        class: 'generic',
        category,
        title,
        fundId: input.fundId,
        shareClassId: input.shareClassId ?? null,
        periodEnd: periodEnd as string | null,
        language,
        visibility,
        storageKey: key,
        mimeType,
        sizeBytes: bytes.length,
        pageCount: mimeType === 'application/pdf' ? pageCountOf(bytes, mimeType) : 1,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        source: 'in_app',
        uploadedBy: w.rights.userId,
        publishedAt: visibility === 'staff_only' ? null : w.now,
        createdAt: w.now,
      })
      .returning()
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: input.fundId,
      action: 'fund.document_filed',
      after: {
        documentId,
        category,
        shareClassId: input.shareClassId ?? null,
        visibility,
        ...(size ? { width: size.width, height: size.height } : {}),
      },
      staffOnly: true,
    })
    return ok(doc as typeof t.document.$inferSelect)
  })
}

/**
 * An image's size in pixels from its header: PNG's IHDR, a JPEG's first frame (SOF), WebP's
 * VP8, VP8L or VP8X chunk; null when none is read.
 */
export function imageSize(b: Buffer): { width: number; height: number } | null {
  if (b.length >= 24 && b[0] === 0x89 && b.toString('latin1', 12, 16) === 'IHDR') {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1] as number
      const length = b.readUInt16BE(i + 2)
      // SOF0 to SOF15, but DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
      }
      i += 2 + length
    }
    return null
  }
  if (isWebp(b) && b.length >= 30) {
    const chunk = b.toString('latin1', 12, 16)
    if (chunk === 'VP8 ') {
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
    }
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (chunk === 'VP8X') {
      return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
    }
  }
  return null
}

/** A fund's generic document of this category, not deleted, with its class: or null. */
export async function fundDocument(
  db: Database | Parameters<Parameters<Database['transaction']>[0]>[0],
  fundId: string,
  id: unknown,
  category: FundDocumentCategory,
) {
  if (typeof id !== 'string' || !UUID.test(id)) return null
  const [doc] = await db
    .select({
      id: t.document.id,
      shareClassId: t.document.shareClassId,
      mimeType: t.document.mimeType,
      visibility: t.document.visibility,
      publishedAt: t.document.publishedAt,
    })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, id),
        eq(t.document.fundId, fundId),
        eq(t.document.class, 'generic'),
        eq(t.document.category, category),
        isNull(t.document.deletedAt),
      ),
    )
  return doc ?? null
}

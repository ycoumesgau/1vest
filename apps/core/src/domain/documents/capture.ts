import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import { authorize, loadRights, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  isEntityPerson,
  PERSON_PIECE_CATEGORY,
  PERSON_PIECE_KIND,
} from '../institutional/entity-persons'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer, write, writer } from '../write'
import { type Document, prepareUpload, registerUpload } from './service'
import type { Storage } from './storage'

/**
 * MOB-06 (#443; investor PRD 1.13, rule 3; the MPhoto frame): « Prendre la photo avec mon
 * téléphone ». The investor's computer asks a link for one piece of her file; the phone opens it
 * from a QR code and sends a photo per page or face, each shown on the computer as it arrives;
 * « Reprendre » sends one in place of another; « Terminer » ends the link. The link opens no
 * session: its token, kept as a digest, is its only key, for its validity (BO-94, ten minutes by
 * default) and until « Terminer »; it shows nothing of the file but the kind of document asked.
 * Each photo is filed as one she dropped, under her rights read again when it arrives, so a right
 * lost meanwhile, or her account disabled, files nothing.
 */

/** BO-94 « Lien de capture depuis le téléphone » (investor PRD 1.13): its validity, in minutes. */
export const CAPTURE_MINUTES_PARAMETER = 'documents.capture_link_minutes'
export const CAPTURE_MINUTES = 10
/** The photos one link takes: the faces and pages of one piece. */
export const MAX_PHOTOS = 6
export const CAPTURE_CREATED = 'document.capture_link_created'
export const CAPTURE_OPENED = 'document.capture_link_opened'
export const CAPTURE_REPLACED = 'document.capture_photo_replaced'

/** A photo: what a phone's camera gives, among the types an upload accepts. */
const PHOTO_TYPES = ['image/jpeg', 'image/png']

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

type Link = typeof t.captureLink.$inferSelect

async function validityMinutes(db: Database): Promise<number> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, CAPTURE_MINUTES_PARAMETER))
  const v = row?.value
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : CAPTURE_MINUTES
}

/**
 * `POST …/files/{id}/capture-links` `{ category, requirementId?, personId? }`: a link for one
 * piece; with `personId`, the identity piece of one of the entity's people, on its item (INV-64).
 */
export async function createCaptureLink(
  db: Database,
  rights: Rights,
  input: { fileId: string; category?: unknown; requirementId?: unknown; personId?: unknown },
  now: Date = new Date(),
): Promise<Outcome<{ id: string; token: string; path: string; expiresAt: Date }>> {
  if (rights.audience !== 'investor' || !UUID.test(input.fileId)) return notFound()
  const fileId = input.fileId.toLowerCase()
  const allowed = await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!allowed.allowed) return notFound()
  const category = typeof input.category === 'string' ? input.category.trim() : ''
  if (!category || category.length > 60) return invalid({ category: 'required' })
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  if (!file) return notFound()
  let requirementId: string | null = null
  let requirementKind: string | null = null
  if (input.requirementId !== undefined && input.requirementId !== null) {
    if (typeof input.requirementId !== 'string' || !UUID.test(input.requirementId)) {
      return invalid({ requirementId: 'uuid' })
    }
    const [req] = await db
      .select({ fileId: t.requirement.investorFileId, kind: t.requirement.kind })
      .from(t.requirement)
      .where(eq(t.requirement.id, input.requirementId.toLowerCase()))
    if (req?.fileId !== fileId) return invalid({ requirementId: 'not_this_files' })
    requirementId = input.requirementId.toLowerCase()
    requirementKind = req.kind
  }
  // A person's piece: on its item, as `registerUpload` files it, for one of the entity's people.
  let personId: string | null = null
  if (input.personId !== undefined && input.personId !== null) {
    const asked = typeof input.personId === 'string' ? input.personId.toLowerCase() : ''
    if (!UUID.test(asked)) return invalid({ personId: 'not_in_the_graph' })
    if (requirementKind !== PERSON_PIECE_KIND) return invalid({ personId: 'not_for_this_item' })
    if (category !== PERSON_PIECE_CATEGORY) return invalid({ category: 'not_for_a_person' })
    if (!(await isEntityPerson(db, file.holderId, asked, now))) {
      return invalid({ personId: 'not_in_the_graph' })
    }
    personId = asked
  } else if (requirementKind === PERSON_PIECE_KIND) {
    // The people's item is answered person by person: a link for no one would end refused.
    return invalid({ personId: 'required' })
  }
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + (await validityMinutes(db)) * 60_000)
  const link = await write(db, async (tx) => {
    const [row] = await tx
      .insert(t.captureLink)
      .values({
        tokenHash: digest(token),
        userId: rights.userId,
        holderId: file.holderId,
        investorFileId: fileId,
        requirementId,
        personId,
        category,
        expiresAt,
        createdAt: now,
      })
      .returning()
    const created = row as Link
    await record(tx, writer(rights, { now }), {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: CAPTURE_CREATED,
      after: { category },
      staffOnly: true,
    })
    return created
  })
  return ok({ id: link.id, token, path: `/capture/${token}`, expiresAt })
}

export type CaptureState = 'waiting' | 'opened' | 'received' | 'finished' | 'expired'

const stateOf = (l: Link, now: Date): CaptureState => {
  const photos = l.documentIds.length
  if (l.finishedAt || (l.expiresAt <= now && photos > 0)) return 'finished'
  if (l.expiresAt <= now) return 'expired'
  if (photos > 0) return 'received'
  return l.openedAt ? 'opened' : 'waiting'
}

/** `GET …/capture-links/{id}`: what the computer's drop zone polls, its own links only. */
export async function readCaptureLink(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<
  Outcome<{
    state: CaptureState
    documentIds: string[]
    /** The latest photo, as before several were taken (#443). */
    documentId: string | null
    expiresAt: Date
  }>
> {
  if (!UUID.test(id) || rights.audience !== 'investor') return notFound()
  const [l] = await db
    .select()
    .from(t.captureLink)
    .where(and(eq(t.captureLink.id, id.toLowerCase()), eq(t.captureLink.userId, rights.userId)))
  if (!l) return notFound()
  return ok({
    state: stateOf(l, now),
    documentIds: l.documentIds,
    documentId: l.documentIds.at(-1) ?? null,
    expiresAt: l.expiresAt,
  })
}

/** The link a token names, while it may still be used. */
async function liveLink(db: Database, token: string, now: Date): Promise<Link | null> {
  if (!token || token.length > 100) return null
  const [l] = await db
    .select()
    .from(t.captureLink)
    .where(
      and(
        eq(t.captureLink.tokenHash, digest(token)),
        isNull(t.captureLink.finishedAt),
        gt(t.captureLink.expiresAt, now),
      ),
    )
  return l ?? null
}

/** The investor's rights now, as the link's maker: none once her account is disabled. */
async function makerRights(db: Database, l: Link, now: Date): Promise<Rights | null> {
  const [user] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.id, l.userId), isNull(t.appUser.disabledAt)))
  if (!user) return null
  return loadRights(db, { sessionId: 'capture', userId: l.userId, audience: 'investor' }, now)
}

/**
 * `GET /v1/capture/{token}`: the kind of document asked and the step's kind (`requirement`'s,
 * which the page names), the photos already sent; the computer reads « Téléphone connecté ».
 */
export async function openCapture(
  db: Database,
  token: string,
  now: Date = new Date(),
): Promise<Outcome<{ category: string; step: string | null; photos: number; expiresAt: Date }>> {
  const l = await liveLink(db, token, now)
  if (!l) return notFound()
  await markOpened(db, l, now)
  let step: string | null = null
  if (l.requirementId) {
    const [req] = await db
      .select({ kind: t.requirement.kind })
      .from(t.requirement)
      .where(eq(t.requirement.id, l.requirementId))
    step = req?.kind ?? null
  }
  return ok({ category: l.category, step, photos: l.documentIds.length, expiresAt: l.expiresAt })
}

/** « Téléphone connecté »: the first time the phone reaches the link, by its page or an upload. */
async function markOpened(db: Database, l: Link, now: Date): Promise<void> {
  if (l.openedAt) return
  await write(db, async (tx) => {
    const [first] = await tx
      .update(t.captureLink)
      .set({ openedAt: now })
      .where(and(eq(t.captureLink.id, l.id), isNull(t.captureLink.openedAt)))
      .returning({ id: t.captureLink.id })
    if (!first) return
    await record(tx, writer(anonymousOf(l), { now }), {
      subjectType: 'investor_file',
      subjectId: l.investorFileId,
      holderId: l.holderId,
      action: CAPTURE_OPENED,
      staffOnly: true,
    })
  })
}

/** The timeline's actor for what the phone does: the link's maker, by no session. */
const anonymousOf = (l: Link): Rights => ({
  sessionId: 'capture',
  userId: l.userId,
  audience: 'investor',
  grants: [],
  firms: [],
  staffRoles: [],
})

/**
 * `POST /v1/capture/{token}/uploads` `{ mimeType, sizeBytes, replaces? }`: where the next photo
 * goes; with `replaces`, one of this link's photos taken again (« Reprendre »), past the count.
 */
export async function prepareCapture(
  db: Database,
  storage: Storage,
  token: string,
  input: { mimeType?: unknown; sizeBytes?: unknown; replaces?: unknown },
  now: Date = new Date(),
): Promise<Outcome<{ url: string; token: string }>> {
  const l = await liveLink(db, token, now)
  if (!l) return notFound()
  const retake =
    typeof input.replaces === 'string' && l.documentIds.includes(input.replaces.toLowerCase())
  if (!retake && l.documentIds.length >= MAX_PHOTOS) return invalid({ photos: 'max' })
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  if (!PHOTO_TYPES.includes(mimeType)) return invalid({ mimeType: 'not_accepted' })
  const rights = await makerRights(db, l, now)
  if (!rights) return notFound()
  // The same refusals and the same day's cap as a file dropped on the computer (#160).
  const prepared = await prepareUpload(db, writer(rights, { now }), storage, {
    holderId: l.holderId,
    investorFileId: l.investorFileId,
    mimeType,
    sizeBytes: typeof input.sizeBytes === 'number' ? input.sizeBytes : 0,
  })
  if (!prepared.ok) return prepared
  await db
    .update(t.captureLink)
    .set({ uploadKey: prepared.value.key, mimeType })
    .where(eq(t.captureLink.id, l.id))
  await markOpened(db, l, now)
  return ok({ url: prepared.value.url, token: prepared.value.token })
}

/**
 * `POST /v1/capture/{token}/document` `{ replaces? }`: the photo uploaded is filed as the
 * investor's, now; with `replaces`, a photo this link sent before (« Reprendre ») is withdrawn.
 */
export async function sendCapture(
  db: Database,
  storage: Storage,
  token: string,
  input: { replaces?: unknown } = {},
  now: Date = new Date(),
  /** What follows a filing on an item, as a drop's: its automatic reading (BO-41). */
  onFiled?: (w: Writer, requirementId: string, documentId: string) => void,
): Promise<Outcome<{ documentId: string; photos: number }>> {
  const l = await liveLink(db, token, now)
  if (!l) return notFound()
  if (!l.uploadKey || !l.mimeType) return invalid({ file: 'nothing_uploaded' })
  const replaces =
    typeof input.replaces === 'string' && UUID.test(input.replaces)
      ? input.replaces.toLowerCase()
      : null
  if (input.replaces !== undefined && input.replaces !== null && !replaces) {
    return invalid({ replaces: 'uuid' })
  }
  if (replaces && !l.documentIds.includes(replaces)) return invalid({ replaces: 'not_this_links' })
  if (!replaces && l.documentIds.length >= MAX_PHOTOS) return invalid({ photos: 'max' })
  // The upload claimed first, so that two sends of one photo file it once.
  const [claimed] = await db
    .update(t.captureLink)
    .set({ uploadKey: null, mimeType: null })
    .where(and(eq(t.captureLink.id, l.id), eq(t.captureLink.uploadKey, l.uploadKey)))
    .returning({ id: t.captureLink.id })
  if (!claimed) return invalid({ file: 'nothing_uploaded' })
  const rights = await makerRights(db, l, now)
  if (!rights) return notFound()
  const w = writer(rights, { now })
  const filed: Outcome<Document> = await registerUpload(db, w, storage, {
    holderId: l.holderId,
    investorFileId: l.investorFileId,
    requirementId: l.requirementId,
    ...(l.personId ? { personId: l.personId } : {}),
    key: l.uploadKey,
    category: l.category,
    // A file name, as a drop names it from the file: not a text of the interface.
    title: `photo-${now.toISOString().slice(0, 10)}.${l.mimeType === 'image/png' ? 'png' : 'jpg'}`,
    mimeType: l.mimeType,
  })
  // A photo refused (its type, its content) is not kept: the phone takes another.
  if (!filed.ok) return filed
  const documentId = filed.value.id
  const photos = await write(db, async (tx) => {
    const [row] = await tx
      .update(t.captureLink)
      .set({
        documentIds: replaces
          ? sql`(SELECT coalesce(jsonb_agg(CASE WHEN e = to_jsonb(${replaces}::text) THEN to_jsonb(${documentId}::text) ELSE e END), '[]'::jsonb) FROM jsonb_array_elements(${t.captureLink.documentIds}) e)`
          : sql`${t.captureLink.documentIds} || jsonb_build_array(${documentId}::text)`,
      })
      .where(eq(t.captureLink.id, l.id))
      .returning({ documentIds: t.captureLink.documentIds })
    if (replaces) {
      await tx
        .update(t.document)
        .set({ deletedAt: now })
        .where(and(eq(t.document.id, replaces), eq(t.document.holderId, l.holderId)))
      await record(tx, w, {
        subjectType: 'document',
        subjectId: replaces,
        holderId: l.holderId,
        action: CAPTURE_REPLACED,
        after: { by: documentId },
        staffOnly: true,
      })
    }
    return row?.documentIds.length ?? 0
  })
  if (l.requirementId) onFiled?.(w, l.requirementId, documentId)
  return ok({ documentId, photos })
}

/** `POST /v1/capture/{token}/done`: « Terminer », the link serves no more. */
export async function finishCapture(
  db: Database,
  token: string,
  now: Date = new Date(),
): Promise<Outcome<{ photos: number }>> {
  const l = await liveLink(db, token, now)
  if (!l) return notFound()
  const [row] = await db
    .update(t.captureLink)
    .set({ finishedAt: now, uploadKey: null, mimeType: null })
    .where(and(eq(t.captureLink.id, l.id), isNull(t.captureLink.finishedAt)))
    .returning({ documentIds: t.captureLink.documentIds })
  if (!row) return notFound()
  return ok({ photos: row.documentIds.length })
}

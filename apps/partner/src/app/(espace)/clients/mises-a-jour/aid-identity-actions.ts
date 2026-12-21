'use server'

import { revalidatePath } from 'next/cache'
import { type DraftAnswer, draftAnswer } from '../../../../lib/aid'
import { identityBlockOf, readStateOf, TWO_SIDED } from '../../../../lib/aid-identity'
import { type IdentityReading, partner } from '../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i
const isText = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max
const LIST = '/clients/mises-a-jour'
/** The category an identity piece is filed under (INV-41). */
const IDENTITY_DOCUMENT = 'identity_document'

/** What the drop of a face answers the drawer (D2 v184 `PAR-26-aide` 18 a to 18 d). */
export type AidPieceAnswer =
  | {
      ok: true
      documentId: string
      reading: IdentityReading | null
      unread?: 'unavailable' | 'readings'
    }
  /**
   * `unreadable`: the file could not be read, and is gone (18 c); `again`: the face asked shows
   * the other one, and is gone (PAR-24-verso); `closed`: the file is no longer the adviser's to fill.
   */
  /** `limit`: `core`'s cap (429), said as such, never « Réessayez » (#897). */
  | { ok: false; error: 'unreadable' | 'again' | 'closed' | 'limit' | 'failed' }

/**
 * A face of the new identity piece dropped in « Aider le client »: filed on the client's file,
 * kept from them until the drawer sends (`unsent`), then read (one reading of the day's share).
 * A file `core` cannot open is refused (18 c); a back that shows the front again, or the reverse,
 * is withdrawn (D2 v176 `PAR-24-verso`). Read nothing, or not read at all, it stays (18 d).
 */
export async function dropAidPiece(input: {
  fileId: unknown
  holderId: unknown
  side: unknown
  uploaded: unknown
}): Promise<AidPieceAnswer> {
  if (!isText(input.fileId, 64) || !ID.test(input.fileId)) return { ok: false, error: 'failed' }
  if (!isText(input.holderId, 64) || !ID.test(input.holderId)) {
    return { ok: false, error: 'failed' }
  }
  const side = input.side === 'back' ? 'back' : 'front'
  const u = (input.uploaded ?? {}) as Record<string, unknown>
  if (!isText(u.key) || !isText(u.mimeType, 64) || !isText(u.title)) {
    return { ok: false, error: 'failed' }
  }
  const filed = await partner
    .addDocument({
      holderId: input.holderId,
      investorFileId: input.fileId,
      key: u.key,
      category: IDENTITY_DOCUMENT,
      title: u.title,
      mimeType: u.mimeType,
      unsent: true,
    })
    .catch(() => null)
  // A file `core` could not open (protected, damaged): 18 c. Nothing was filed.
  if (filed?.status === 400) {
    const fields = (filed.body as { fields?: Record<string, string> }).fields
    return { ok: false, error: fields?.file ? 'unreadable' : 'failed' }
  }
  // The file no longer open to the adviser, or no longer theirs to reach (#897).
  if (filed?.status === 403 || filed?.status === 404 || filed?.status === 409) {
    return { ok: false, error: 'closed' }
  }
  if (filed?.status === 429) return { ok: false, error: 'limit' }
  if (filed?.status !== 201 || !filed.body.id) return { ok: false, error: 'failed' }
  const documentId = filed.body.id
  const read = await partner.identityReading(input.fileId, { documentId }).catch(() => null)
  const letGo = () => partner.withdrawDocument(documentId).catch(() => null)
  if (read?.status === 409) {
    await letGo()
    return { ok: false, error: 'closed' }
  }
  if (read?.status === 429) return { ok: true, documentId, reading: null, unread: 'readings' }
  // Not read now (the engine away, or any other failure): the piece stays, typed by hand (18 d).
  if (read?.status !== 200) return { ok: true, documentId, reading: null, unread: 'unavailable' }
  const seen = read.body.sides ?? null
  // A scan of the whole card is taken as the face asked.
  if (seen && seen !== 'both' && seen !== side) {
    await letGo()
    return { ok: false, error: 'again' }
  }
  return { ok: true, documentId, reading: read.body }
}

/** « Retirer », or the pieces dropped since the drawer opened and let go (« Ne pas enregistrer »). */
export async function withdrawAidPieces(input: { documentIds: unknown }): Promise<void> {
  const ids = Array.isArray(input.documentIds) ? input.documentIds : []
  for (const id of ids.slice(0, 8)) {
    if (isText(id, 64) && ID.test(id)) await partner.withdrawDocument(id).catch(() => null)
  }
}

/**
 * « Enregistrer » (18 f): the drawer kept as the adviser's draft, apart from the file; nothing
 * reaches the client. An empty drawer leaves no draft. Answers whether it was kept.
 */
export async function saveAidIdentityDraft(input: {
  fileId: unknown
  state: unknown
}): Promise<DraftAnswer> {
  if (!isText(input.fileId, 64) || !ID.test(input.fileId)) return false
  const state = readStateOf(input.state)
  if (!state) return false
  const empty = !state.front && !state.back
  const answer = empty
    ? await partner.dropAidDraft(input.fileId, 'identity').catch(() => null)
    : await partner
        .saveAidDraft(input.fileId, 'identity', state as unknown as Record<string, unknown>)
        .catch(() => null)
  revalidatePath(LIST)
  return draftAnswer(answer?.status)
}

/**
 * « Envoyer à … pour confirmation » (18 e): the new piece and its fields written to the identity
 * block and the file sent to the client, who confirms it (PAR-26-suite state 1), in one request
 * and one transaction of `core`; the adviser's unsent pieces the block names join the file with
 * it. The reading accepted as it was when nothing was changed. The pieces of an earlier draft the
 * drawer no longer holds (`orphans`) are withdrawn once it is sent. Refused, the drawer stays as
 * it is and says so: nothing of it is lost.
 */
export async function sendAidIdentity(input: {
  holderId: unknown
  fileId: unknown
  state: unknown
  orphans: unknown
  locale: unknown
}): Promise<'sent' | 'closed' | 'limit' | 'failed'> {
  const { holderId, fileId } = input
  if (!isText(holderId, 64) || !ID.test(holderId)) return 'failed'
  if (!isText(fileId, 64) || !ID.test(fileId)) return 'failed'
  const state = readStateOf(input.state)
  if (!state?.front) return 'failed'
  if (TWO_SIDED.includes(state.fields.type) && !state.back) return 'failed'
  const file = await partner.file(fileId).catch(() => null)
  if (!file) return 'failed'
  const before = file.blocks?.find((b) => b.kind === 'identity')?.data ?? {}
  const built = identityBlockOf(state, before)
  if (!built) return 'failed'
  // The new piece replaces the old one whole: no back, day or expiry of the old card stays. The
  // block is saved in the sending's own transaction: refused, nothing of it reaches the client.
  const answer = await partner
    .fileAction(fileId, 'send_to_holder', {
      locale: input.locale === 'en' ? 'en' : 'fr',
      block: {
        kind: 'identity',
        data: { ...before, ...built.data },
        ...(built.readingOf ? { readingOf: built.readingOf } : {}),
      },
    })
    .catch(() => null)
  const sent = answer?.status === 200 || answer?.status === 201
  if (sent) {
    const kept = new Set([state.front.documentId, state.back?.documentId])
    const orphans = (Array.isArray(input.orphans) ? input.orphans : []).filter(
      (id) => !kept.has(id as string),
    )
    await withdrawAidPieces({ documentIds: orphans })
  }
  revalidatePath(LIST)
  // The file no longer open to the adviser (sent meanwhile, under review): said so, no retry.
  if (answer?.status === 403 || answer?.status === 404 || answer?.status === 409) return 'closed'
  if (answer?.status === 429) return 'limit'
  return sent ? 'sent' : 'failed'
}

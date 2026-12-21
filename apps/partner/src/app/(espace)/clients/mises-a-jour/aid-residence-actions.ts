'use server'

import { revalidatePath } from 'next/cache'
import { type DraftAnswer, draftAnswer } from '../../../../lib/aid'
import { residenceProofOf, residenceStateOf } from '../../../../lib/aid-residence'
import { partner, type ResidenceReading } from '../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i
const isText = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max
const LIST = '/clients/mises-a-jour'
/** The category the proof of a new tax residence is filed under. */
const RESIDENCE_PROOF = 'residence_proof'

/** What the drop of the proof answers the drawer (D2 v184 `PAR-26-aide` 19 a, as 18 a to 18 d). */
export type ResidencePieceAnswer =
  | {
      ok: true
      documentId: string
      /** Its pages, when `core` counted them (« 1 page · lu automatiquement », 19 a). */
      pages?: number
      reading: ResidenceReading | null
      unread?: 'unavailable' | 'readings'
    }
  /** `unreadable`: the file could not be read, and is gone (18 c); `closed`: no longer open. */
  | { ok: false; error: 'unreadable' | 'closed' | 'limit' | 'failed' }

/**
 * The proof of the new residence dropped in « Aider le client »: filed on the client's file, kept
 * from them until the foot's button (`unsent`), then read (one reading of the day's share). A file
 * `core` cannot open is refused (18 c); read nothing, or not read at all, it stays (18 d).
 */
export async function dropResidenceProof(input: {
  fileId: unknown
  holderId: unknown
  uploaded: unknown
}): Promise<ResidencePieceAnswer> {
  if (!isText(input.fileId, 64) || !ID.test(input.fileId)) return { ok: false, error: 'failed' }
  if (!isText(input.holderId, 64) || !ID.test(input.holderId)) {
    return { ok: false, error: 'failed' }
  }
  const u = (input.uploaded ?? {}) as Record<string, unknown>
  if (!isText(u.key) || !isText(u.mimeType, 64) || !isText(u.title)) {
    return { ok: false, error: 'failed' }
  }
  const filed = await partner
    .addDocument({
      holderId: input.holderId,
      investorFileId: input.fileId,
      key: u.key,
      category: RESIDENCE_PROOF,
      title: u.title,
      mimeType: u.mimeType,
      unsent: true,
    })
    .catch(() => null)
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
  const counted = (filed.body as { pageCount?: unknown }).pageCount
  const pages = typeof counted === 'number' && counted > 0 ? { pages: counted } : {}
  const read = await partner.residenceReading(input.fileId, { documentId }).catch(() => null)
  if (read?.status === 409) {
    await partner.withdrawDocument(documentId).catch(() => null)
    return { ok: false, error: 'closed' }
  }
  if (read?.status === 429) {
    return { ok: true, documentId, ...pages, reading: null, unread: 'readings' }
  }
  // Not read now (the engine away, or any other failure): the proof stays, typed by hand (18 d).
  if (read?.status !== 200) {
    return { ok: true, documentId, ...pages, reading: null, unread: 'unavailable' }
  }
  return { ok: true, documentId, ...pages, reading: read.body }
}

/**
 * « Enregistrer » (18 f): the drawer kept as the adviser's draft, apart from the file; nothing
 * reaches the client. A drawer with no proof and nothing typed leaves no draft.
 */
export async function saveAidResidenceDraft(input: {
  fileId: unknown
  state: unknown
}): Promise<DraftAnswer> {
  if (!isText(input.fileId, 64) || !ID.test(input.fileId)) return false
  const state = residenceStateOf(input.state)
  if (!state) return false
  const empty =
    !state.proof &&
    !state.source &&
    !state.receivedOn &&
    Object.values(state.fields).every((v) => !v)
  const answer = empty
    ? await partner.dropAidDraft(input.fileId, 'residence').catch(() => null)
    : await partner
        .saveAidDraft(input.fileId, 'residence', state as unknown as Record<string, unknown>)
        .catch(() => null)
  revalidatePath(LIST)
  return draftAnswer(answer?.status)
}

/** What the foot's button did (19 c, 19 d), or why it did nothing. */
export type ResidenceAnswer =
  | { ok: true; sent: boolean }
  /** `limit`: `core`'s cap (429), said as such, never « Réessayez » (#897). */
  | { ok: false; error: 'closed' | 'limit' | 'failed' }
  /** Without a proof, a reminder sent meanwhile elsewhere holds this one until `nextAt`. */
  | { ok: false; error: 'later'; nextAt: string }

/**
 * « Rappeler à … de signer » (19 c): with a proof, it joins her file and she is reminded, in one
 * transaction of `core`; within 48 hours of a reminder the proof joins alone (19 d, « Joindre le
 * justificatif »). Without a proof, she is reminded alone. Either way `core` spends the drawer in
 * the same transaction (its draft, the proofs it held or the adviser left unsent). Refused, the
 * drawer stays as it is and says so.
 */
export async function remindWithResidence(input: {
  holderId: unknown
  state: unknown
}): Promise<ResidenceAnswer> {
  if (!isText(input.holderId, 64) || !ID.test(input.holderId)) return { ok: false, error: 'failed' }
  const state = residenceStateOf(input.state)
  if (!state) return { ok: false, error: 'failed' }
  const body = state.proof ? residenceProofOf(state) : {}
  if (!body) return { ok: false, error: 'failed' }
  const answer = await partner.joinResidenceProof(input.holderId, body).catch(() => null)
  revalidatePath(LIST)
  if (answer?.status === 200) {
    // Without a proof, a reminder held by the 48 hours (sent meanwhile elsewhere) did nothing.
    if (!state.proof && !answer.body.sent) {
      return answer.body.nextAt
        ? { ok: false, error: 'later', nextAt: answer.body.nextAt }
        : { ok: false, error: 'failed' }
    }
    return { ok: true, sent: answer.body.sent === true }
  }
  if (answer?.status === 403 || answer?.status === 404 || answer?.status === 409) {
    return { ok: false, error: 'closed' }
  }
  if (answer?.status === 429) return { ok: false, error: 'limit' }
  return { ok: false, error: 'failed' }
}

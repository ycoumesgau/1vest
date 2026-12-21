'use server'

import { type FoundAddress, foundAddresses } from '@1vest/portal/address'
import { api, holderId, ID, write } from '@/lib/core'
import { isFileKind } from '@/lib/file-step'

export type Saved =
  | { ok: true; at: string }
  | { ok: false; status: number; fields?: Record<string, string> }

/**
 * Saves one block of the holder's file as the step holds it (ADR file-fields: the whole block, by
 * PUT). `core` checks the shape, keeps a value that is only wrong as a point, and refuses a key,
 * a type or a choice outside its list with the field's path; a refusal comes back to the step.
 * `readingOf` (#335): the piece whose reading she accepts as proposed, recorded by `core` with the
 * source `ai_proposal_accepted` (foundations 11.1, rule 3).
 */
export async function saveBlock(
  fileId: string,
  kind: string,
  data: Record<string, unknown>,
  options?: { readingOf?: string },
): Promise<Saved> {
  if (!ID.test(fileId) || !isFileKind(kind)) return { ok: false, status: 400 }
  const readingOf = options?.readingOf
  if (readingOf !== undefined && !ID.test(readingOf)) return { ok: false, status: 400 }
  const answer = await write<{ createdAt?: string; fields?: Record<string, string> }>(
    `files/${fileId}/blocks/${kind}`,
    readingOf ? { data, readingOf } : { data },
    'PUT',
  )
  if (answer.status === 200 || answer.status === 201)
    return { ok: true, at: answer.body.createdAt ?? new Date().toISOString() }
  return { ok: false, status: answer.status, fields: answer.body.fields }
}

/** The pieces a step of the file asks first (INV-41, INV-42, INV-45: the piece, then the fields). */
const PIECES = [
  'identity_document',
  'proof_of_address',
  'bank_statement_header',
  // INV-42, rule 4: the three pieces of a person hosted.
  'host_attestation',
  'host_identity_document',
  'host_proof_of_address',
] as const
export type PieceCategory = (typeof PIECES)[number]
const isPiece = (category: string): category is PieceCategory =>
  (PIECES as readonly string[]).includes(category)

/**
 * Where a piece of the file goes: its holder, the file, and what it proves; and the item it
 * answers, if one (INV-106: the proof a declared change asks, which `core` marks received).
 */
export type PiecePlace = {
  holderId: string
  fileId: string
  category: string
  requirementId?: string
  /** One of the entity's people, whose identity piece goes on its item (INV-64). */
  personId?: string
}
const placed = (place: PiecePlace) =>
  (place?.requirementId === undefined || ID.test(place.requirementId)) &&
  typeof place?.holderId === 'string' &&
  typeof place.fileId === 'string' &&
  typeof place.category === 'string' &&
  ID.test(place.holderId) &&
  ID.test(place.fileId) &&
  isPiece(place.category)

/** Step 1 of a piece: `core` names the place in the bucket and signs its upload. */
export async function preparePiece(
  place: PiecePlace,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: boolean; key?: string; url?: string; error?: string }> {
  if (!placed(place) || typeof file?.mimeType !== 'string' || !Number.isFinite(file.sizeBytes))
    return { ok: false }
  const answer = await write<{ key?: string; url?: string; error?: string }>('documents/uploads', {
    holderId: place.holderId,
    investorFileId: place.fileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  const ok = answer.status === 201 || answer.status === 200
  if (ok) return { ok, key: answer.body?.key, url: answer.body?.url }
  // The day's uploads are spent: the drop zone says so (#227).
  return answer.status === 429 && answer.body?.error === 'daily_cap'
    ? { ok: false, error: 'daily_cap' }
    : { ok: false }
}

/**
 * Step 2: the bytes are in the bucket; `core` checks them and files them in the holder's file
 * under the file's name, which the step's row shows. Its id goes in the block (`documentId`).
 */
export async function filePiece(
  place: PiecePlace,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: boolean; id?: string; title?: string }> {
  if (!placed(place) || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false }
  const name = typeof piece.name === 'string' ? piece.name : ''
  const answer = await write<{ id?: string; title?: string }>('documents', {
    holderId: place.holderId,
    investorFileId: place.fileId,
    ...(place.requirementId ? { requirementId: place.requirementId } : {}),
    key: piece.key,
    category: place.category,
    title: name.trim().slice(0, 200) || place.category,
    mimeType: piece.mimeType,
  })
  const ok = (answer.status === 201 || answer.status === 200) && Boolean(answer.body?.id)
  return ok ? { ok, id: answer.body?.id, title: answer.body?.title } : { ok: false }
}

export type { FoundAddress }

/**
 * The addresses in France that start with what the holder typed (INV-42, rule 1), five at most,
 * as `core` finds them; none on a refusal or a failure, and the field stays free. Only a
 * signed-in holder asks.
 */
export async function searchAddress(text: string): Promise<FoundAddress[]> {
  if (typeof text !== 'string') return []
  const q = text.trim().slice(0, 200)
  if (q.length < 3 || !(await holderId())) return []
  try {
    return foundAddresses(await api.addresses(q))
  } catch {
    return []
  }
}

/**
 * INV-48 « Confirmer » on a card: the holder confirms its blocks, one call each (`core` writes
 * each in the history). A block confirmed meanwhile (409 `wrong_status`) is not a failure.
 */
export async function confirmBlocks(blockIds: string[]): Promise<{ ok: boolean; status?: number }> {
  // A card holds a few blocks: anything else is not the screen's.
  if (!Array.isArray(blockIds) || blockIds.length === 0 || blockIds.length > MAX_BLOCKS)
    return { ok: false }
  if (!blockIds.every((id) => typeof id === 'string' && ID.test(id))) return { ok: false }
  for (const id of blockIds) {
    const answer = await write<{ error?: string }>(`blocks/${id}/confirm`, {})
    const already = answer.status === 409 && answer.body.error === 'wrong_status'
    // Refused, `core`'s status, for its class's text (#897).
    if (answer.status !== 200 && !already) return { ok: false, status: answer.status }
  }
  return { ok: true }
}

/** The most blocks one card confirms (the file has eight kinds). */
const MAX_BLOCKS = 12

/** INV-48 « Confirmer avec un code »: `core` sends it to the holder's address, masked here. */
export async function requestFileCode(
  fileId: string,
): Promise<{ ok: boolean; to?: string; status?: number }> {
  if (!ID.test(fileId)) return { ok: false }
  const answer = await write<{ to?: string }>(`files/${fileId}/confirmation-code`, {})
  return answer.status === 201
    ? { ok: true, to: answer.body.to }
    : { ok: false, status: answer.status }
}

/**
 * INV-48 « Confirmer mon dossier »: the code confirms the file, which `core` submits. A refused
 * code says why (`invalid`, `attempts`, `expired`).
 */
export async function confirmFile(
  fileId: string,
  code: string,
): Promise<{ ok: true } | { ok: false; code?: string; status?: number }> {
  if (typeof code !== 'string' || !ID.test(fileId) || !/^\d{6}$/.test(code))
    return { ok: false, code: 'invalid' }
  const answer = await write<{ fields?: Record<string, string> }>(
    `files/${fileId}/actions/confirm`,
    { method: 'email_code', code },
  )
  if (answer.status === 200) return { ok: true }
  return { ok: false, code: answer.body?.fields?.code, status: answer.status }
}

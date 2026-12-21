'use server'

import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import { OWNERSHIP_TEXT_MAX } from '@/lib/entity-ownership'
import { dossierPath, fileAt } from '@/lib/file-key'
import { readEntityFile } from '@/lib/tunnel'

export type { Done }

/**
 * INV-63's writes (D1 v269 `Detention`, suite v30, v50), each one call of `core` with the session,
 * which decides whether the reader may and checks every link: its refusal comes back as it is (a
 * 400's fields on the panel, a 409's gate), never guessed here.
 */

const refused = { ok: false, status: 400 } as const
const ACTIONS = [
  'validate',
  'correct',
  'discard',
  'restore',
  'edit',
  'remove',
  'correct_refused',
] as const
export type LinkAction = (typeof ACTIONS)[number]

/** What the panels post: the holder, what it holds, the proof. */
export type LinkBody = {
  kind?: 'person' | 'organisation'
  firstNames?: string
  lastName?: string
  legalName?: string
  legalForm?: string | null
  country?: string | null
  registrationNumber?: string | null
  listed?: boolean
  regulated?: boolean
  public?: boolean
  to?: string
  type?: string
  percentBp?: number | null
  startsOn?: string | null
  function?: string | null
  means?: string
  detail?: string
  sourceDocumentId?: string | null
  sourcePage?: number | null
  reason?: string | null
}

const dossier = (id: string) => revalidatePath(dossierPath(id), 'layout')
const isBody = (b: unknown): b is LinkBody =>
  typeof b === 'object' && b !== null && !Array.isArray(b)

/** « Ajouter au graphe » (v269 `DetentionAjout`, v30 8 to 10). */
export async function addLink(id: string, body: LinkBody): Promise<Done> {
  if (!isBody(body)) return refused
  const answer = await write(fileAt(id)`/ownership`, body)
  dossier(id)
  return done(answer)
}

/** A gesture on one link: « Valider », « Corriger », « Écarter », « Rétablir », « Modifier », … */
export async function actOnLink(
  id: string,
  linkId: string,
  action: LinkAction,
  body: LinkBody = {},
): Promise<Done> {
  if (!ID.test(linkId) || !(ACTIONS as readonly string[]).includes(action) || !isBody(body))
    return refused
  const answer = await write(fileAt(id)`/ownership/links/${linkId}/${action}`, body)
  dossier(id)
  return done(answer)
}

/** « Envoyer pour revue », « Renvoyer pour revue »: `core` refuses it with its reason. */
export async function sendOwnership(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/sections/ownership/review`, {})
  dossier(id)
  return done(answer)
}

/** A one-time banner's key, as `core` takes it: what it answers, the link, the date. */
const SEEN_KEY = /^(anyway|answer|removed):[0-9a-f-]{36}:[0-9TZ:.-]{0,30}$/

/**
 * A one-time banner seen (D1 (suite) v62 19 a, 21 a, 21 b), by « Voir le lien » or the node's box
 * opened: `core` keeps the mark for this member. Nothing to say when it fails: the banner shows
 * again next time, never an error on the page.
 */
export async function markAnswersSeen(id: string, keys: string[]): Promise<{ ok: boolean }> {
  if (!ID.test(id) || !Array.isArray(keys)) return { ok: false }
  const wanted = keys.filter((k) => typeof k === 'string' && SEEN_KEY.test(k)).slice(0, 20)
  if (wanted.length === 0) return { ok: false }
  const answer = await write(fileAt(id)`/ownership/seen`, { keys: wanted })
  return { ok: answer.status === 200 }
}

const INEXACT = ['who', 'nature', 'percent', 'missing'] as const
export type LinkInexact = (typeof INEXACT)[number]

/**
 * « Envoyer le signalement » on a link read on a document (v50 11 d, #1217): what is inexact, what
 * is exact, and a piece if one was joined. `core` keeps the link as it is until 1vest answers.
 */
export async function reportLink(
  id: string,
  linkId: string,
  report: { inexact: LinkInexact; text: string; documentId?: string },
): Promise<Done> {
  const text = typeof report?.text === 'string' ? report.text.trim() : ''
  if (!ID.test(linkId) || !(INEXACT as readonly string[]).includes(report?.inexact)) return refused
  if (!text) return { ok: false, status: 400, fields: { text: 'required' } }
  if (text.length > OWNERSHIP_TEXT_MAX)
    return { ok: false, status: 400, fields: { text: 'too_long' } }
  if (report.documentId !== undefined && !ID.test(report.documentId)) return refused
  const answer = await write(fileAt(id)`/ownership/links/${linkId}/report`, {
    inexact: [report.inexact],
    text,
    ...(report.documentId ? { documentId: report.documentId } : {}),
  })
  dossier(id)
  return done(answer)
}

/** What the panel's document added (v30 3) is filed as: a piece of the section, on the file. */
const PROOF = 'ownership_proof'

/** The file the document goes in, read again here: never a place the page would send. */
async function proofPlace(id: string) {
  if (!ID.test(id)) return null
  const file = await readEntityFile(id)
  if (!file?.fileId || !file.canFill) return null
  return { holderId: file.holderId, investorFileId: file.fileId }
}

/** « Ajouter un document », step 1: `core` names the place in the bucket and signs its upload. */
export async function prepareOwnershipProof(
  id: string,
  piece: { mimeType: string; sizeBytes: number },
): Promise<{ ok: true; url: string; key: string } | { ok: false }> {
  const place = await proofPlace(id)
  if (!place || typeof piece?.mimeType !== 'string' || !Number.isFinite(piece.sizeBytes))
    return { ok: false }
  const answer = await write<{ key?: string; url?: string }>('documents/uploads', {
    ...place,
    mimeType: piece.mimeType,
    sizeBytes: piece.sizeBytes,
  })
  const { key, url } = answer.body ?? {}
  return (answer.status === 200 || answer.status === 201) && key && url
    ? { ok: true, key, url }
    : { ok: false }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them on the file. */
export async function fileOwnershipProof(
  id: string,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: true; id: string } | { ok: false }> {
  const place = await proofPlace(id)
  if (!place || typeof piece?.key !== 'string' || typeof piece.mimeType !== 'string')
    return { ok: false }
  const name = typeof piece.name === 'string' ? piece.name.trim().slice(0, 200) : ''
  const answer = await write<{ id?: string }>('documents', {
    ...place,
    key: piece.key,
    category: PROOF,
    title: name || PROOF,
    mimeType: piece.mimeType,
  })
  dossier(id)
  return (answer.status === 200 || answer.status === 201) && answer.body?.id
    ? { ok: true, id: answer.body.id }
    : { ok: false }
}

/** A link read on the document added, for the panel to pre-fill (v30 3 b). */
export type ProofLink = {
  holder:
    | { kind: 'person'; firstNames: string | null; lastName: string | null }
    | { kind: 'entity'; name: string | null }
  to: string | null
  nature: 'owns_capital' | 'owns_voting_rights' | 'usufruct' | 'bare_ownership'
  percentBp: number
  page: number | null
}

/** Step 3: `core` reads it; nothing is proposed in the graph. Not read: nothing pre-filled. */
export async function readOwnershipProof(
  id: string,
  documentId: string,
): Promise<{ ok: boolean; links: ProofLink[] }> {
  if (!ID.test(id) || typeof documentId !== 'string' || !ID.test(documentId))
    return { ok: false, links: [] }
  const answer = await write<{ links?: ProofLink[] }>(fileAt(id)`/ownership-reading`, {
    documentId,
  })
  return answer.status === 200 && Array.isArray(answer.body?.links)
    ? { ok: true, links: answer.body.links }
    : { ok: false, links: [] }
}

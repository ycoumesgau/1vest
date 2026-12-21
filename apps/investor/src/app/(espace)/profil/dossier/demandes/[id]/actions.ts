'use server'

import { revalidatePath } from 'next/cache'
import { at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import { sayer } from '@/lib/text'

/**
 * The answer to what 1vest asks on her file (D1 suite v11 `DossierDemande`, #934): the piece,
 * dropped then filed on its requirement, and the message on the request's thread, each one call
 * of `core` with the session, which decides whether she may.
 */

/** Where a piece goes: her file, and the requirement it answers, if any (a free request has none). */
export type FilePlace = {
  holderId: string
  investorFileId: string
  requirementId: string | null
  /** « Justificatif de domicile de moins de trois mois »: the document's title, never a file name. */
  title: string
}

const fresh = () => {
  revalidatePath('/profil/dossier', 'layout')
  revalidatePath('/')
}

/** Step 1 of a piece: `core` gives an address of the bucket for this holder. */
export async function prepareFileUpload(
  place: FilePlace,
  file: { mimeType: string; sizeBytes: number },
): Promise<Done & { key?: string; url?: string }> {
  const answer = await write<{ key?: string; url?: string }>('documents/uploads', {
    holderId: place.holderId,
    subscriptionId: null,
    investorFileId: place.investorFileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  return { ...done(answer), key: answer.body?.key, url: answer.body?.url }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them on the requirement. */
export async function registerFileUpload(
  place: FilePlace,
  key: string,
  mimeType: string,
): Promise<Done> {
  const answer = await write('documents', {
    holderId: place.holderId,
    subscriptionId: null,
    investorFileId: place.investorFileId,
    requirementId: place.requirementId,
    key,
    category: 'proof',
    title: place.title,
    mimeType,
  })
  fresh()
  return done(answer)
}

/**
 * A document that answers a request with no piece (BO-24: « un document, un message ou les
 * deux », D1 suite v11 `DossierDemande`): filed in her file, then attached to an answer on the
 * thread, which `core` takes with a message: « Document joint à ma réponse. ».
 */
export async function answerWithDocument(
  requestId: string,
  place: FilePlace,
  key: string,
  mimeType: string,
  /** Her message typed beside it, sent in the same answer; else « Document joint à ma réponse. ». */
  note?: string,
): Promise<Done> {
  const filed = await write<{ id?: string }>('documents', {
    holderId: place.holderId,
    subscriptionId: null,
    investorFileId: place.investorFileId,
    requirementId: null,
    key,
    category: 'proof',
    title: place.title,
    mimeType,
  })
  const kept = done(filed)
  if (!kept.ok || !filed.body?.id) return kept.ok ? { ok: false, status: 502 } : kept
  const x = await sayer()
  const answer = await write(at`requests/${requestId}/answer`, {
    body: note?.trim() || x.say('inv.asks.attached'),
    documentIds: [filed.body.id],
  })
  fresh()
  return done(answer)
}

/** A message on the request's thread; the last answer returns the file to review (`core`). */
export async function answerFileRequest(requestId: string, body: string): Promise<Done> {
  const answer = await write(at`requests/${requestId}/answer`, { body })
  fresh()
  return done(answer)
}

/**
 * « Je l'ai envoyé par e-mail » (D1 suite v18 `DossierEnvoyeEmail`, #985): one click, no
 * confirmation; `core` keeps the request open, stops its reminders and asks the middle office to
 * attach the piece.
 */
export async function sayEmailed(requestId: string): Promise<Done> {
  const answer = await write(at`requests/${requestId}/actions/sent_by_email`, {})
  fresh()
  return done(answer)
}

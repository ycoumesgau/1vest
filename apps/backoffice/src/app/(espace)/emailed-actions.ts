'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../lib/answers'
import { bo, fileOf, subscriptionOf, write } from '../../lib/core'
import { closedHref, emailedState, threadAnchor } from '../../lib/emailed'
import { ownPath } from '../../lib/paths'

/**
 * #972 (D3 v209 `BO-21-email-etats`): the middle office's answers to a piece the holder said
 * sent by e-mail, and « Répondre pour son compte ». The request and its holder are read again
 * here from `core`, never taken from the page; `core` decides every right and every rule.
 */

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** Back to the tab, the gesture closed, with what happened, at the request's thread. */
const landing = (back: string, requestId: string, key: 'fait' | 'erreur', value: string) =>
  `${withParam(closedHref(back), key, value)}#${threadAnchor(requestId)}`

/** The holder of a request's order or file, as `core` serves them to this session. */
async function holderOfRequest(requestId: string) {
  const r = await bo.request(requestId)
  if (!r) return null
  if (r.subscriptionId) {
    const s = await subscriptionOf(r.subscriptionId)
    return s?.holderId ? { r, holderId: s.holderId } : null
  }
  if (r.investorFileId) {
    const f = await fileOf(r.investorFileId)
    return f?.holderId ? { r, holderId: f.holderId } : null
  }
  return null
}

/**
 * « Joindre la pièce reçue », step 1: `core` gives a signed URL for a new document of the
 * holder, which the browser sends the bytes to. Only for a request still said sent by e-mail.
 */
export async function prepareEmailed(
  requestId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const place = await holderOfRequest(requestId)
  if (!place || emailedState(place.r) !== 'emailed') return { error: 'unavailable' }
  const upload = await write<{ key?: string; url?: string }>('documents/uploads', {
    holderId: place.holderId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * Step 2: the bytes are there; `core` files the piece as received by e-mail and answers the
 * request for the holder, in one transaction. The page then shows the request closed.
 */
export async function attachEmailed(
  requestId: string,
  piece: { key: string; mimeType: string; title: string },
  body: string,
  back: string,
): Promise<{ error: string } | { to: string }> {
  const answer = await write(`requests/${encodeURIComponent(requestId)}/actions/attach_emailed`, {
    key: piece.key,
    mimeType: piece.mimeType,
    title: piece.title,
    body: body.trim(),
  })
  if (answer.status === 401) return { error: 'session' }
  const error = outcome(answer.status, answer.body)
  if (error) return { error }
  revalidatePath('/', 'layout')
  // The page goes there itself: a redirect would come back to the caller as a thrown error.
  return { to: landing(ownPath(back), requestId, 'fait', 'request.attach_emailed') }
}

/** « Pièce introuvable », confirmed by « Prévenir la cliente »: the request waits again. */
export async function emailNotFound(form: FormData) {
  const id = text(form, 'request')
  const back = ownPath(text(form, 'back'))
  const answer = await write(`requests/${encodeURIComponent(id)}/actions/not_found`)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  redirect(landing(back, id, error ? 'erreur' : 'fait', error ?? 'request.not_found'))
}

/** « Répondre pour son compte » (7.1): the answer without a piece, written for the holder. */
export async function answerForHolder(form: FormData) {
  const id = text(form, 'request')
  const back = ownPath(text(form, 'back'))
  const body = text(form, 'body')
  // Nothing written is said under the field, the form kept open (`core` refuses it too).
  if (!body) redirect(withParam(back, 'erreur', 'invalid.body.required'))
  const answer = await write(`requests/${encodeURIComponent(id)}/answer`, { body })
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  if (error) redirect(withParam(back, 'erreur', error))
  redirect(landing(back, id, 'fait', 'request.answer'))
}

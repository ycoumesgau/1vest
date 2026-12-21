'use server'

import { refusedAs } from '@1vest/portal/refusal'
import { partner } from '../../../../lib/core'
import { fileDocument, uploadedIn } from '../../../../lib/documents'
import { mayAnswerForClient } from '../../../../lib/guards'
import { moveOn } from '../../../../lib/move-on'

/** What a form of PAR-33 shows back: the fields refused, by name, or a general error. */
export type TrackState = {
  error?: string
  fields?: Record<string, string>
  /** The document's key was offered to `core` to file: a new try sends the bytes again. */
  spent?: boolean
} | null

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : null
}

/** PAR-33 state 5: the order is cancelled, its reason required (until approval, `core` says). */
export async function cancelOrder(_: TrackState, form: FormData): Promise<TrackState> {
  const id = text(form, 'id') ?? ''
  const reason = text(form, 'reason')?.trim()
  if (!reason) return { fields: { reason: 'missing' } }
  const answer = await partner.act(id, 'cancel', { reason })
  if (answer.status !== 200) return { error: refusedAs(answer.status) }
  moveOn(`/souscriptions/${id}`, `/souscriptions/${id}`)
}

/**
 * PAR-34 (drawn as PAR-33 state 3): the adviser answers a request made to the client, on the
 * client's behalf, with the document received (the document first, then the words). The
 * document's origin and day of receipt wait on `core` (write 7, asked): it is filed as given in
 * the application.
 */
export async function answerForClient(_: TrackState, form: FormData): Promise<TrackState> {
  const id = text(form, 'id') ?? ''
  const holderId = text(form, 'holderId') ?? ''
  const requestId = text(form, 'requestId') ?? ''
  const body = text(form, 'body')?.trim()
  if (!body) return { fields: { body: 'missing' } }
  const request = await partner.request(requestId)
  // Answered or closed since the page was drawn: said as such (#897 lot E).
  if (!mayAnswerForClient(request, id)) return { error: request ? 'changed' : 'failed' }
  // A document received was sent from the browser to `core`'s signed URL (#185): the form carries
  // its key.
  const document = uploadedIn(form, 'document')
  // A key without its type or name is refused, never dropped from the answer.
  // A key without its type or name, or bytes from a page drawn before #185, are refused, never
  // dropped from the answer.
  const bytes = form.get('document')
  if (!document && (form.has('documentKey') || (bytes instanceof File && bytes.size > 0))) {
    return { fields: { document: 'content' } }
  }
  const documentIds: string[] = []
  if (document) {
    const stored = await fileDocument(document, {
      holderId,
      subscriptionId: id,
      category: 'request_answer',
    })
    if ('error' in stored) return { fields: { document: stored.error }, spent: true }
    documentIds.push(stored.id)
  }
  const answer = await partner.answer(requestId, { body, documentIds })
  if (answer.status !== 200 && answer.status !== 201) {
    return { error: refusedAs(answer.status), ...(document ? { spent: true } : {}) }
  }
  moveOn(`/souscriptions/${id}?repondu=1`, `/souscriptions/${id}`)
}

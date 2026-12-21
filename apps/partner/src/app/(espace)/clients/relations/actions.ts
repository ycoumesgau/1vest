'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { partner } from '../../../../lib/core'

/**
 * What PAR-20-relation shows back after a gesture (D2 v123): the invitation sent, resent or
 * revoked; the message `core` refused; or a failure.
 */
export type RelationActionState = {
  done?: 'sent' | 'resent' | 'revoked'
  fields?: Record<string, string>
  error?: Refusal | 'failed'
} | null

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** « Envoyer l'invitation »: the adviser 1vest proposed invites her, with the message. */
export async function inviteFromRequest(
  _: RelationActionState,
  form: FormData,
): Promise<RelationActionState> {
  const id = text(form, 'requestId')
  const message = text(form, 'message')
  if (!message) return { fields: { message: 'required' } }
  const { status, body } = await partner.inviteFromRequest(id, {
    referentAdviserId: text(form, 'referent'),
    message,
    locale: text(form, 'locale') === 'en' ? 'en' : 'fr',
  })
  if (status >= 200 && status < 300) {
    revalidatePath(`/clients/relations/${id}`)
    return { done: 'sent' }
  }
  // Only the message is the adviser's to correct here; any other refusal (a referent no longer
  // in the firm, a language) is a failure said as such, never a silent click.
  if (status === 400 && body.fields?.message) return { fields: { message: body.fields.message } }
  return { error: refusedAs(status) }
}

/** « Renvoyer l'invitation » or « Annuler l'invitation ». */
export async function actOnInvitation(
  _: RelationActionState,
  form: FormData,
): Promise<RelationActionState> {
  const action = text(form, 'action') === 'revoke' ? 'revoke' : 'resend'
  const { status } = await partner.invitationAction(text(form, 'invitationId'), action)
  if (status >= 200 && status < 300) {
    revalidatePath(`/clients/relations/${text(form, 'requestId')}`)
    return { done: action === 'revoke' ? 'revoked' : 'resent' }
  }
  return { error: refusedAs(status) }
}

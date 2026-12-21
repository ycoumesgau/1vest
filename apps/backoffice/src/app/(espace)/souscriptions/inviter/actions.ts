'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'
import { amountOfEuros, INVITE_PAGE } from '../../../../lib/lp-invitations'

/** What a refused sending says: each field's word under its field, or the form's. */
export type Sent = { fields?: Record<string, string>; error?: string } | null

const text = (form: FormData, key: string) => {
  const v = form.get(key)
  return typeof v === 'string' ? v : ''
}

/**
 * « Envoyer l'invitation » (D3 v152 `BO-23-nouvelle`, v226 frames 2 to 5): the group, new or
 * chosen, the fund, the amount, the contact, chosen or new, and the message, sent to `core` in
 * one request; then the page again, its toast and the row first. A refusal comes back to the
 * form, each word under its field.
 */
export async function invite(_: Sent, form: FormData): Promise<Sent> {
  const isNew = text(form, 'groupMode') === 'new'
  const chosen = text(form, 'contact')
  const typed = text(form, 'amount')
  const amount = amountOfEuros(typed)
  if (amount === false) return { fields: { amount: 'invalid' } }
  const contact =
    chosen === 'new'
      ? { name: text(form, 'name'), email: text(form, 'email'), position: text(form, 'position') }
      : chosen
        ? {
            name: text(form, 'contactName'),
            email: text(form, 'contactEmail'),
            position: text(form, 'contactPosition'),
          }
        : null
  const answer = await write<{ subscription?: { id: string }; hasAccess?: boolean }>(
    'lp-invitations',
    {
      ...(isNew
        ? { newGroupName: text(form, 'newGroupName') }
        : { clientGroupId: text(form, 'clientGroupId') }),
      fundId: text(form, 'fundId'),
      ...(amount ? { amount } : {}),
      ...(text(form, 'subscriptionId') ? { subscriptionId: text(form, 'subscriptionId') } : {}),
      ...(contact ? { contact } : {}),
      message: text(form, 'message'),
    },
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 400 && answer.body.fields) return { fields: answer.body.fields }
  const error = outcome(answer.status, answer.body)
  if (error || !answer.body.subscription) return { error: error ?? 'failed' }
  revalidatePath('/souscriptions', 'layout')
  const done = withParam(
    withParam(INVITE_PAGE, 'fait', answer.body.hasAccess ? 'sent.access' : 'sent'),
    'ligne',
    answer.body.subscription.id,
  )
  redirect(done)
}

/**
 * « Renvoyer » and « Révoquer » (D3 v226 frame 6): `core`'s gesture on the start link; « Renvoyer »
 * revokes the link sent and sends a new one. The page then says it in its toast.
 */
export async function manageLink(
  invitationId: string,
  subscriptionId: string,
  action: 'resend' | 'revoke',
): Promise<{ error: string } | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(invitationId) || !/^[0-9a-f-]{36}$/i.test(subscriptionId)) {
    return { error: 'invalid' }
  }
  const answer = await write(`invitations/${invitationId}/actions/${action}`)
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return { error }
  revalidatePath('/souscriptions', 'layout')
  redirect(
    withParam(
      withParam(INVITE_PAGE, 'fait', action === 'resend' ? 'resent' : 'revoked'),
      'ligne',
      subscriptionId,
    ),
  )
}

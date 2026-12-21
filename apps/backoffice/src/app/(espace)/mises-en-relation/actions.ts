'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../lib/answers'
import { write } from '../../../lib/core'

/**
 * The writes of « Être mis en relation » (#253, D3 v98 `BO-25-relation`): propose a firm and one
 * of its advisers, or close the request « sans suite ». `core` decides every right and rule; a
 * route it does not serve yet answers 404, and the page says it is not available.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const here = (id: string) => `/mises-en-relation/${encodeURIComponent(id)}`

export async function proposeRelation(form: FormData) {
  const id = text(form, 'request')
  const answer = await write(`adviser-requests/${encodeURIComponent(id)}/actions/propose`, {
    adviserFirmId: text(form, 'firm'),
    adviserUserId: text(form, 'adviser'),
    message: text(form, 'message'),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  // The proposed state draws its own banner (`BO-25-relation-proposee`).
  redirect(withParam(here(id), error ? 'erreur' : 'fait', error ?? 'relation.proposed'))
}

export async function closeRelation(form: FormData) {
  const id = text(form, 'request')
  const note = text(form, 'note')
  const answer = await write(`adviser-requests/${encodeURIComponent(id)}/actions/close`, {
    reason: text(form, 'reason'),
    ...(note ? { note } : {}),
    tellClient: form.get('tellClient') === 'on',
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  // A refusal keeps the dialog open over the request; a closed request goes back to the queue.
  if (error) redirect(withParam(`${here(id)}?clore=1`, 'erreur', error))
  redirect(withParam('/', 'fait', 'relation.closed'))
}

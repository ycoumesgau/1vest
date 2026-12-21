'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../lib/answers'
import { contactHref } from '../../../lib/contacts'
import { write } from '../../../lib/core'

/**
 * « Cliente contactée » (BO-26, D3 v108): the middle office closes the task of a contact request,
 * with a note or not. `core` decides who may (any member of the middle office) and keeps the note
 * staff's, on the task's line; the page shows the task closed, read again from `core`.
 */
export async function markContacted(form: FormData) {
  const value = form.get('task')
  const id = typeof value === 'string' ? value.trim() : ''
  const typed = form.get('note')
  const note = typeof typed === 'string' ? typed.trim() : ''
  const answer = await write(`tasks/${encodeURIComponent(id)}/contacted`, note ? { note } : {})
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  redirect(withParam(contactHref(id), error ? 'erreur' : 'fait', error ?? 'contact.done'))
}

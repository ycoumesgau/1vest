'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../lib/answers'
import { write } from '../../../lib/core'

/**
 * BO-80 « Simuler l'envoi » (D3 v145 `BO-80-a-envoyer`, lot 7, #439): one payment to send marked
 * as sent; a statement's pays its statement, the last of a distribution pays the distribution.
 * `core` decides every right and every rule; the list says what happened (`?fait=`, a toast) or
 * what `core` refused (`?erreur=`).
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** Back to the list the action came from, on this site only. */
const backOf = (value: string) =>
  value.startsWith('/operations') && !value.startsWith('//') ? value : '/operations?sens=envoyer'

export async function sendOutgoing(form: FormData) {
  const id = text(form, 'payment')
  const back = backOf(text(form, 'back'))
  const answer = await write(`payments/${encodeURIComponent(id)}/send`)
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath('/', 'layout')
  redirect(withParam(back, error ? 'erreur' : 'fait', error ?? 'payment.sent'))
}

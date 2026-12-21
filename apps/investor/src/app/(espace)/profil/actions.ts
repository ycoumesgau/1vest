'use server'

import type { AskAnswer, ConfirmAnswer } from '@/components/email-change'
import { write } from '@/lib/core'

/**
 * INV-100's change of e-mail address (D1 v222 `ProfilEmail`, `ProfilEmailCode`; `core`, lot 3):
 * `core` sends the code to the new address, keeps its time and its tries, and refuses an address
 * another space uses or the change of a demo profile.
 */

type Refusal = {
  error?: string
  current?: string
  fields?: Record<string, string>
}

/** « Recevoir le code »: sent by `core` to the new address. Again: resent. */
export async function askEmailCode(email: string): Promise<AskAnswer> {
  if (typeof email !== 'string' || email.length > 320) return { ok: false, error: 'invalid' }
  const answer = await write<Refusal>('me/email-change', { email: email.trim() })
  if (answer.status === 201) return { ok: true }
  const field = answer.body?.fields?.email
  if (answer.status === 400 && field === 'same') return { ok: false, error: 'same' }
  if (answer.status === 400 && field === 'invalid') return { ok: false, error: 'invalid' }
  if (answer.status === 409 && answer.body?.current === 'email_taken')
    return { ok: false, error: 'taken' }
  if (answer.status === 409 && answer.body?.current === 'demo_profile')
    return { ok: false, error: 'demo' }
  // Three codes in an hour (per account or per mailbox), or the day's cap of outside e-mails.
  if (answer.status === 429 && answer.body?.error === 'too_many_requests')
    return { ok: false, error: 'hour' }
  if (answer.status === 429 && answer.body?.error === 'daily_cap')
    return { ok: false, error: 'today' }
  return { ok: false, error: 'failed' }
}

/** « Confirmer »: the code typed; the address the account now signs in with. */
export async function confirmEmail(code: string): Promise<ConfirmAnswer> {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return { ok: false, code: 'invalid' }
  const answer = await write<Refusal & { email?: string }>('me/email-change/confirm', { code })
  if (answer.status === 200 && typeof answer.body.email === 'string')
    return { ok: true, email: answer.body.email }
  const field = answer.body?.fields?.code
  if (answer.status === 400 && (field === 'invalid' || field === 'attempts' || field === 'expired'))
    return { ok: false, code: field }
  if (answer.status === 409 && answer.body?.current === 'email_taken')
    return { ok: false, code: 'taken' }
  return { ok: false }
}

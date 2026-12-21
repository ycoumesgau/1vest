'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { confirmedByAllCorrect } from '@/lib/blocks'
import { forgetIssued, markIssued, wasIssued } from '@/lib/code-issued'
import { api, at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import { REASON_MOST } from '@/lib/orders'

export type { Done }

/** The code sent by e-mail: six digits. */
const CODE = /^\d{6}$/

/**
 * The journey's writes (INV-50 to INV-54), each one call of `core` with the session: `core`
 * decides whether the client may, and its answer comes back as it is. A refusal is shown on
 * the step, never hidden.
 */

/** The cookie that keeps « Tout est exact » for one order, when nothing was left to confirm. */
const infoCookie = (id: string) => `iv_inv_info_${id.replace(/[^0-9a-f]/g, '')}`

export async function informationConfirmed(id: string) {
  return (await cookies()).get(infoCookie(id))?.value === '1'
}

/**
 * INV-50 « Tout est exact »: every block the card draws, entered for the client and not confirmed
 * yet, of the order's holder (`core` confirms one block per call, and writes each in its history). A block
 * already confirmed meanwhile (409 `wrong_status`) is not a failure; any other refusal is. When
 * nothing was left to confirm, nothing is written: the cookie only lets « Continuer » through.
 */
export async function confirmInformation(id: string): Promise<Done> {
  const sub = await api.subscription(id)
  const file = sub?.holderId ? await api.file(sub.holderId) : null
  if (!file) return { ok: false, status: 404 }
  // One call per block: a failure part-way leaves the first ones confirmed, and a retry skips
  // them (409 `wrong_status`).
  // An account the back office entered asks its own code: the order goes on, it waits (D3 v133).
  for (const block of file.blocks.filter(confirmedByAllCorrect)) {
    const answer = await write<{ error?: string }>(at`blocks/${block.id}/confirm`, {})
    const already = answer.status === 409 && answer.body.error === 'wrong_status'
    if (answer.status !== 200 && !already) return done(answer)
  }
  ;(await cookies()).set(infoCookie(id), '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 86_400,
  })
  revalidatePath(`/souscrire/${id}`, 'layout')
  return { ok: true }
}

/** INV-51: the key information document opened, with its version (`core` stamps the time). */
export async function openKid(id: string, version: string): Promise<Done> {
  const answer = await write(at`subscriptions/${id}/kid`, { version })
  revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/**
 * INV-52 and INV-53: the client's own answers (régime fiscal, origine des fonds, démarchage). An
 * answer that changes withdraws its group's acceptance in `core`: the groups still accepted come
 * back with the answer, for the screen to follow them.
 */
export async function saveAnswers(
  id: string,
  answers: Record<string, unknown>,
): Promise<Done & { accepted?: string[] }> {
  const answer = await write<{ declarationsAccepted?: { key: string }[] | null }>(
    at`subscriptions/${id}`,
    { answers },
    'PATCH',
  )
  revalidatePath(`/souscrire/${id}`, 'layout')
  const accepted = answer.body?.declarationsAccepted
  return {
    ...done(answer),
    ...(Array.isArray(accepted) ? { accepted: accepted.map((d) => d.key) } : {}),
  }
}

/**
 * INV-52 (D1 `Montant`): the amount she enters on her own order, in cents, before the entry fee.
 * Only a whole positive number leaves the portal; `core` checks the class's minimum and whether
 * the amount is still hers to set (400 `fields.amount`).
 */
export async function saveAmount(id: string, amount: unknown): Promise<Done> {
  if (!Number.isSafeInteger(amount) || (amount as number) <= 0)
    return { ok: false, status: 400, fields: { amount: 'invalid' } }
  const answer = await write(at`subscriptions/${id}`, { amount }, 'PATCH')
  revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/**
 * INV-52, rule 7: « J'ai compris cet avertissement et je souhaite continuer », for the amount, the
 * threshold and the top of the band the screen showed (`core` refuses it when one changed).
 */
export async function acceptConcentration(
  id: string,
  shown: { amount: number; threshold: number; base: number },
): Promise<Done> {
  // What the screen showed, whole numbers only: a value left out would skip `core`'s check that
  // the screen is not stale.
  const whole = [shown?.amount, shown?.threshold, shown?.base].every((n) => Number.isInteger(n))
  if (!whole) return { ok: false, status: 400, fields: { concentration: 'required' } }
  const answer = await write(at`subscriptions/${id}/concentration`, {
    amount: shown.amount,
    threshold: shown.threshold,
    base: shown.base,
  })
  revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/**
 * INV-52 « Demander une modification » (an advised order waiting for the signature): the order
 * goes back to the adviser with the client's message, the signatory only (`core`). An empty or
 * too long message never leaves the portal.
 */
export async function askChange(id: string, reason: unknown): Promise<Done> {
  const text = typeof reason === 'string' ? reason.trim() : ''
  if (!text) return { ok: false, status: 400, fields: { reason: 'required' } }
  if (text.length > REASON_MOST) return { ok: false, status: 400, fields: { reason: 'too_long' } }
  const answer = await write(at`subscriptions/${id}/actions/ask_change`, { reason: text })
  if (answer.status >= 200 && answer.status < 300) await forgetIssued(id)
  revalidatePath(`/souscrire/${id}`, 'layout')
  revalidatePath(`/souscriptions/${id}`)
  revalidatePath('/')
  return done(answer)
}

/** INV-53: one group of declarations accepted, by the holder only. */
export async function acceptDeclarations(id: string, groups: string[]): Promise<Done> {
  const answer = await write(at`subscriptions/${id}/declarations`, { groups })
  revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/** INV-53 « Continuer » on an order still to complete: it goes to the adviser, or to signature. */
export async function complete(id: string): Promise<Done> {
  const answer = await write(at`subscriptions/${id}/actions/complete`, {})
  revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/**
 * INV-54: a document to read, its page reached, read once its last page was shown (#68). A line
 * is named by its category and the version read, as `core` serves it.
 */
export async function recordReading(
  id: string,
  category: string,
  version: string,
  page: number,
  read: boolean,
): Promise<Done> {
  const answer = await write(at`subscriptions/${id}/readings`, {
    category,
    version,
    page,
    ...(read ? { done: true } : {}),
  })
  if (read) revalidatePath(`/souscrire/${id}`, 'layout')
  return done(answer)
}

/** INV-54 « Recevoir le code par e-mail »: `core` sends the code to the session's address. */
export async function requestCode(id: string): Promise<Done & { to?: string }> {
  const answer = await write<{ to?: string }>(at`subscriptions/${id}/signature-code`, {})
  if (answer.status >= 200 && answer.status < 300) await markIssued(id, 'sign')
  return { ...done(answer), to: answer.body?.to }
}

/**
 * INV-54 « Signer »: with the code received by e-mail. `core` checks the code and the readings
 * (#68); this action also refuses first, so an order is never signed through the portal while
 * `core` does not serve the readings or one is not done, without a code `core` said it sent, nor
 * with a code of the wrong form.
 */
export async function sign(id: string, code: string): Promise<Done> {
  if (!CODE.test(code)) return { ok: false, status: 400 }
  // No code said sent (or its mark expired): asked again, never « the order changed » (#897 E).
  if (!(await wasIssued(id, 'sign'))) return { ok: false, status: 400, fields: { code: 'expired' } }
  const readings = await api.readings(id)
  if (!readings || readings.length === 0 || readings.some((r) => !r.readAt))
    return { ok: false, status: 409 }
  const answer = await write(at`subscriptions/${id}/actions/sign`, { method: 'email_code', code })
  revalidatePath(`/souscrire/${id}`, 'layout')
  revalidatePath(`/souscriptions/${id}`)
  return done(answer)
}

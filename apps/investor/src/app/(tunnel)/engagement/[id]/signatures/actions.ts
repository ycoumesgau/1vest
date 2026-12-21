'use server'

import { faceIdConfirmation } from '@1vest/portal/native/server'
import { revalidatePath } from 'next/cache'
import { markIssued, wasIssued } from '@/lib/code-issued'
import { api, at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'

export type { Done }

/** The code sent by e-mail: six digits. */
const CODE = /^\d{6}$/
const CATEGORIES = ['kid', 'regulation', 'subscription_form']

/**
 * INV-68's writes, each one call of `core` with the session: the reading of a document, the
 * code asked, the signature of the commitment (`sign_institutional`). `core` decides whether the
 * reader may sign, and refuses while a document is unread; the portal refuses first what it
 * knows is not ready, so a signature never leaves it without a code `core` said it sent.
 */

/** A document read before signing, its page reached; read once its last page was shown. */
export async function recordReading(
  id: string,
  category: string,
  version: string,
  page: number,
  read: boolean,
): Promise<Done> {
  if (typeof category !== 'string' || !CATEGORIES.includes(category)) return refused
  if (typeof version !== 'string' || version.length === 0 || version.length > 200) return refused
  if (!Number.isSafeInteger(page) || page < 0) return refused
  const answer = await write(at`subscriptions/${id}/readings`, {
    category,
    version,
    page,
    ...(read === true ? { done: true } : {}),
  })
  if (read === true) revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

/** « Recevoir le code par e-mail »: `core` sends it to the session's address. */
export async function requestCode(id: string): Promise<Done & { to?: string }> {
  const answer = await write<{ to?: string }>(at`subscriptions/${id}/signature-code`, {})
  if (answer.status >= 200 && answer.status < 300) await markIssued(id, 'sign')
  return { ...done(answer), to: answer.body?.to }
}

/** « Signer »: the commitment signed for the entity, with the code received by e-mail. */
export async function sign(id: string, code: string): Promise<Done> {
  if (typeof code !== 'string' || !CODE.test(code)) return { ok: false, status: 400 }
  if (!(await wasIssued(id, 'sign'))) return { ok: false, status: 409 }
  if (!(await allRead(id))) return { ok: false, status: 409 }
  const answer = await write(at`subscriptions/${id}/actions/sign_institutional`, {
    method: 'email_code',
    code,
  })
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

/** « Signer avec Face ID » in the app (MOB-04): the phone's proof over `core`'s challenge. */
export async function signWithFaceId(id: string, message: string, proof: string): Promise<Done> {
  const how = await faceIdConfirmation({ purpose: 'sign', subscriptionId: id }, message, proof)
  if (!how) return { ok: false, status: 400 }
  if (!(await allRead(id))) return { ok: false, status: 409 }
  const answer = await write(at`subscriptions/${id}/actions/sign_institutional`, how)
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

const refused = { ok: false, status: 400 } as const

async function allRead(id: string) {
  const readings = await api.readings(id)
  return Boolean(readings && readings.length > 0 && readings.every((r) => r.readAt))
}

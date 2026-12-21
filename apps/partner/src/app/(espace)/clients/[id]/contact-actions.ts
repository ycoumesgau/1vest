'use server'

import { revalidatePath } from 'next/cache'
import { partner } from '../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i

export type ResendAnswer =
  | { ok: true }
  | { ok: false; error: 'later'; nextAt: string }
  | { ok: false; error: 'failed'; status?: number }

/**
 * « Renvoyer l'invitation » in PAR-21's « Contact » block (D2 v178 `PAR-26-suite` state 15 a):
 * `core` sends the client's open invitation again, by PAR-26's 48 hours.
 */
export async function resendInvitation(holderId: string): Promise<ResendAnswer> {
  if (typeof holderId !== 'string' || !ID.test(holderId)) return { ok: false, error: 'failed' }
  const answer = await partner.resendInvitation(holderId)
  revalidatePath(`/clients/${holderId}`)
  if (answer.status !== 200) return { ok: false, error: 'failed', status: answer.status }
  if (answer.body.sent) return { ok: true }
  return answer.body.nextAt
    ? { ok: false, error: 'later', nextAt: answer.body.nextAt }
    : { ok: false, error: 'failed' }
}

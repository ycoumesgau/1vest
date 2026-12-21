'use server'

import { revalidatePath } from 'next/cache'
import { holderId, ID, write } from '@/lib/core'

/**
 * INV-03 « Un conseiller vous invite » (#253): her answer to a firm's invitation, one call of
 * `core` each with the session. Accepting with the switch on shows her direct orders to the firm
 * she joins, a second call once she is its client (`core` turns the switch off on acceptance).
 * That second call refused, her orders stay hidden (the safe way) and her acceptance stands: she
 * can still show them in « Votre conseiller » (INV-102).
 */
export async function answerInvitation(
  invitationId: string,
  answer: 'accept' | 'decline',
  showDirect = false,
): Promise<{ ok: boolean; status?: number }> {
  // A server action can be called with any arguments: only these, as the page sends them.
  if (typeof invitationId !== 'string' || !ID.test(invitationId)) return { ok: false }
  if ((answer !== 'accept' && answer !== 'decline') || typeof showDirect !== 'boolean') {
    return { ok: false }
  }
  if (answer === 'decline') {
    const declined = await write(`invitations/${invitationId}/actions/decline`, {})
    revalidatePath('/', 'layout')
    return declined.status === 200 ? { ok: true } : { ok: false, status: declined.status }
  }
  const accepted = await write('invitations/accept', { invitationId })
  if (accepted.status !== 200) return { ok: false, status: accepted.status }
  const holder = showDirect ? await holderId() : null
  if (holder) await write(`holders/${holder}/actions/show-direct-orders`, { shown: true })
  revalidatePath('/', 'layout')
  return { ok: true }
}

/**
 * « Demander un autre conseiller » once a firm's invitation ended (D1 `InvitationCabinetEtats`):
 * her request goes back to sales (`core`'s `another`). `to`, the address 1vest writes to, as
 * her request reads it, is only said back to her.
 */
export async function askAnotherAdviser(
  requestId: string,
  to: string,
): Promise<{ ok: true; to: string } | { ok: false; status?: number }> {
  if (typeof requestId !== 'string' || !ID.test(requestId) || typeof to !== 'string') {
    return { ok: false }
  }
  const answer = await write(`adviser-requests/${requestId}/actions/another`, {})
  if (answer.status !== 200) return { ok: false, status: answer.status }
  revalidatePath('/', 'layout')
  return { ok: true, to }
}

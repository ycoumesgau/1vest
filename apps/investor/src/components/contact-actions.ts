'use server'

import { ID, write } from '@/lib/core'

/** The cases the investor portal asks about (`core`'s `request-contact`, assisted-contact ADR). */
const CASES = [
  'joint',
  'minor',
  'protected_adult',
  'dismemberment',
  'company',
  'administered',
  'us_person',
  'outside_eea',
  'not_suitable',
  'transfer',
] as const
export type ContactCase = (typeof CASES)[number]
export type Asked =
  | { ok: true; at: string }
  | {
      ok: false
      error: 'contact_requested'
      /** The request still open, when `core` names it in its 409. */
      open?: { requestedAt: string; channel: 'email' | 'phone' }
    }
  | { ok: false; error: 'no_phone' | 'failed'; status?: number }

/**
 * « Demander à être contactée » (D1 `BrancheAssistee`, `TestBloque`, `TestEltifRefuse`): a task
 * for the middle office on her current file, her adviser told without her words. `core` checks
 * that the holder is hers, holds one request open at a time (409), and a phone when she asks
 * for a call (400 `channel: no_phone`).
 */
export async function requestContact(
  holderId: string,
  kind: ContactCase,
  ask: { channel: 'email' | 'phone'; message: string },
): Promise<Asked> {
  if (!ID.test(holderId) || !CASES.includes(kind)) return { ok: false, error: 'failed' }
  if (ask.channel !== 'email' && ask.channel !== 'phone') return { ok: false, error: 'failed' }
  const message = ask.message.trim().slice(0, 2000)
  const answer = await write<{
    requestedAt?: string
    /** On a 409, the request still open (`core`'s `wrong_status`, `contact_requested`). */
    request?: { requestedAt?: unknown; channel?: unknown }
    error?: string
    fields?: Record<string, string>
  }>(`holders/${holderId}/actions/request-contact`, {
    case: kind,
    channel: ask.channel,
    ...(message ? { message } : {}),
  })
  if (answer.status === 201 && answer.body?.requestedAt)
    return { ok: true, at: answer.body.requestedAt }
  if (answer.status === 409) {
    const { requestedAt, channel } = answer.body?.request ?? {}
    return typeof requestedAt === 'string' && (channel === 'email' || channel === 'phone')
      ? { ok: false, error: 'contact_requested', open: { requestedAt, channel } }
      : { ok: false, error: 'contact_requested' }
  }
  if (answer.body?.fields?.channel === 'no_phone') return { ok: false, error: 'no_phone' }
  return { ok: false, error: 'failed', status: answer.status }
}

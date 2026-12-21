'use server'

import { ID, write } from '@/lib/core'

/**
 * INV-102's writes, each one call of `core` with the session: her switch on her holder (#253),
 * and « Être mis en relation » (#245), with the fund she was looking at when there is one.
 */

/** « Montrer à mon cabinet mes souscriptions faites seule », on or off. */
export async function showDirectOrders(
  holderId: string,
  shown: boolean,
): Promise<{ ok: boolean; status?: number }> {
  if (!ID.test(holderId) || typeof shown !== 'boolean') return { ok: false }
  const answer = await write(`holders/${holderId}/actions/show-direct-orders`, { shown })
  return answer.status === 200 ? { ok: true } : { ok: false, status: answer.status }
}

/** A request for an adviser: the address 1vest will write to; an open one answers the same. */
export async function askIntroduction(
  fundId?: string,
): Promise<{ ok: true; to: string } | { ok: false; status?: number }> {
  if (fundId !== undefined && !ID.test(fundId)) return { ok: false }
  const answer = await write<{ to?: unknown }>('adviser-requests', fundId ? { fundId } : {})
  return (answer.status === 200 || answer.status === 201) && typeof answer.body.to === 'string'
    ? { ok: true, to: answer.body.to }
    : { ok: false, status: answer.status }
}

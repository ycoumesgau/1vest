import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import { invalid, ok } from '../outcome'
import { listPayments } from '.'

/** The most subscriptions one call reads the payments of. */
export const PAYMENTS_OF_MAX = 100

/**
 * The payments of several subscriptions at once (BO-80's list, #1126): each read as
 * `listPayments` reads one, with its own right, so a subscription the session may not read is
 * left out, never told apart from one with no payment.
 */
export async function listPaymentsOf(db: Database, rights: Rights, ids: readonly string[]) {
  const unique = [...new Set(ids)]
  if (unique.length > PAYMENTS_OF_MAX) return invalid({ subscriptions: 'too_many' })
  const read = await Promise.all(unique.map((id) => listPayments(db, rights, id)))
  const items: Record<string, unknown[]> = {}
  unique.forEach((id, i) => {
    const one = read[i]
    if (one?.ok) items[id] = one.value
  })
  return ok({ items })
}

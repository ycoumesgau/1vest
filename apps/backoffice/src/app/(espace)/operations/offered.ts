import type { Payment, Subscription } from '../../../lib/core'

/** How an order pays: the method it holds, else the one asked at signature, else a transfer. */
export const methodOf = (s: Subscription) =>
  s.paymentMethod?.method ?? (s.answers.paymentMethod as string | undefined) ?? 'transfer'

/**
 * An order « Simuler un virement reçu » offers (BO-80): approved, paid by transfer, something left
 * to pay. Its row's link says so (`data-awaits`), the way of a guided journey (J1, J3).
 */
export const awaitsTransfer = (s: Subscription) =>
  s.status === 'approved' && methodOf(s) === 'transfer' && (s.funds?.remainder ?? 1) > 0

/** An order paid, its centralisation next (`data-paid`): funded. */
export const paid = (s: Subscription) => s.status === 'funded'

/**
 * An order paid in full (D3 v214 `BO-80-ordre-paye`): funded, nothing left, by the transfers
 * matched to it, how many, the last one's day and amount (the toast of a simulation); `null` otherwise (a direct debit keeps its line).
 */
export function paidInFull(
  s: Subscription,
  payments: readonly Payment[],
): { n: number; last: string | null; lastAmount: number } | null {
  const received = payments.filter((p) => p.status === 'matched' && p.method === 'transfer')
  if (!paid(s) || (s.funds?.remainder ?? 0) > 0 || received.length === 0) return null
  const latest = [...received].sort((a, b) => (a.matchedAt ?? '').localeCompare(b.matchedAt ?? ''))[
    received.length - 1
  ]
  return {
    n: received.length,
    last: latest?.matchedAt ?? null,
    lastAmount: latest?.receivedAmount ?? latest?.expectedAmount ?? 0,
  }
}

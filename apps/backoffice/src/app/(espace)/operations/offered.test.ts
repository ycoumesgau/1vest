import { describe, expect, it } from 'vitest'
import type { Payment, Subscription } from '../../../lib/core'
import { awaitsTransfer, paid, paidInFull } from './offered'

/** An order as BO-80 reads it: what the simulation and a guided journey's way look at. */
const order = (
  status: string,
  remainder: number | null,
  method: string | null = 'transfer',
): Subscription =>
  ({
    status,
    funds: remainder === null ? undefined : { remainder },
    paymentMethod: method ? { method } : null,
    answers: {},
  }) as unknown as Subscription

describe('the orders « Simuler un virement reçu » offers (BO-80, J1 and J3’s way)', () => {
  it('offers an approved order by transfer with something left to pay', () => {
    expect(awaitsTransfer(order('approved', 3_060_000))).toBe(true)
    // No funds read yet: approved by transfer, all of it left.
    expect(awaitsTransfer(order('approved', null))).toBe(true)
    // Nothing left (an exact transfer matched, its funding held by a gate): never again.
    expect(awaitsTransfer(order('approved', 0))).toBe(false)
    // By direct debit: the debit's own simulation.
    expect(awaitsTransfer(order('approved', 3_060_000, 'direct_debit'))).toBe(false)
    // Not approved yet (before BO-21's check), or funded.
    expect(awaitsTransfer(order('under_review', 3_060_000))).toBe(false)
    expect(awaitsTransfer(order('funded', 0))).toBe(false)
  })

  it('says paid only of a funded order', () => {
    expect([order('funded', 0), order('approved', 0), order('units_issued', 0)].map(paid)).toEqual([
      true,
      false,
      false,
    ])
  })
})

describe('an order paid in full (D3 v214 `BO-80-ordre-paye`)', () => {
  const line = (status: string, method: string, matchedAt: string | null, amount = 100) =>
    ({ status, method, matchedAt, receivedAmount: amount }) as unknown as Payment
  it('counts its matched transfers and says the last one’s day', () => {
    const two = [
      line('matched', 'transfer', '2026-11-12T09:00:00Z', 1_000_000),
      line('matched', 'transfer', '2026-11-10T09:00:00Z', 1_500_000),
    ]
    expect(paidInFull(order('funded', 0), two)).toEqual({
      n: 2,
      last: '2026-11-12T09:00:00Z',
      lastAmount: 1_000_000,
    })
    expect(paidInFull(order('funded', 0), two.slice(1))).toEqual({
      n: 1,
      last: '2026-11-10T09:00:00Z',
      lastAmount: 1_500_000,
    })
  })

  it('is nothing before it is funded, with something left, or paid by direct debit', () => {
    const one = [line('matched', 'transfer', '2026-11-12T09:00:00Z')]
    expect(paidInFull(order('approved', 0), one)).toBe(null)
    expect(paidInFull(order('funded', 100), one)).toBe(null)
    expect(paidInFull(order('funded', 0), [line('matched', 'direct_debit', null)])).toBe(null)
    expect(paidInFull(order('funded', 0), [line('received', 'transfer', null)])).toBe(null)
  })
})

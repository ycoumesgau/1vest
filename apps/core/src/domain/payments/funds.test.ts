import { describe, expect, it } from 'vitest'
import type * as t from '../db/schema'
import { fundsFrom } from './funds'

type Payment = typeof t.payment.$inferSelect
type Subscription = typeof t.subscription.$inferSelect

/** An order of 25 000 € with 1 % of entry fee: it asks 25 250 €. */
const order = { amount: 2_500_000, entryFeeBp: 100 } as Subscription
const line = (
  direction: Payment['direction'],
  status: Payment['status'],
  expectedAmount: number,
  receivedAmount: number | null = null,
) => ({ direction, status, expectedAmount, receivedAmount }) as Payment

describe('the funds of an order, from its payment lines', () => {
  it('asks the amount and the entry fee, and holds nothing before any transfer', () => {
    expect(fundsFrom(order, [line('incoming', 'expected', 2_525_000)])).toEqual({
      asked: 2_525_000,
      matched: 0,
      toCheck: 0,
      clearing: 0,
      refunded: 0,
      net: 0,
      remainder: 2_525_000,
      surplus: 0,
      settled: false,
    })
  })

  it('is settled by two transfers and a refund whose net is what it asks', () => {
    const funds = fundsFrom(order, [
      line('incoming', 'matched', 2_525_000, 1_500_000),
      line('incoming', 'matched', 1_025_000, 1_125_000),
      line('outgoing', 'refunded', 100_000),
    ])
    expect([funds.matched, funds.refunded, funds.net, funds.remainder, funds.surplus]).toEqual([
      2_625_000, 100_000, 2_525_000, 0, 0,
    ])
    expect(funds.settled).toBe(true)
  })

  it('counts what was received, never what was expected', () => {
    const funds = fundsFrom(order, [line('incoming', 'matched', 2_525_000, 2_515_000)])
    expect([funds.net, funds.remainder, funds.settled]).toEqual([2_515_000, 10_000, false])
  })

  it('counts money to check in what is still to be paid, and never as settled', () => {
    const toCheck = fundsFrom(order, [line('incoming', 'mismatch', 2_525_000, 2_525_000)])
    expect([toCheck.toCheck, toCheck.net, toCheck.remainder, toCheck.settled]).toEqual([
      2_525_000,
      0,
      0,
      false,
    ])
    // What it asks is matched, and another transfer is to check beside it.
    const beside = fundsFrom(order, [
      line('incoming', 'matched', 2_525_000, 2_525_000),
      line('incoming', 'received', 10_000, 10_000),
    ])
    expect([beside.net, beside.surplus, beside.settled]).toEqual([2_525_000, 0, false])
  })

  it('counts a debit inside its clearing delay apart: nothing to check, nothing left to pay, not settled', () => {
    const debit = { ...line('incoming', 'received', 2_525_000, 2_525_000), method: 'direct_debit' }
    const clearing = fundsFrom(order, [debit as Payment])
    expect([
      clearing.clearing,
      clearing.toCheck,
      clearing.net,
      clearing.remainder,
      clearing.settled,
    ]).toEqual([2_525_000, 0, 0, 0, false])
    // Once matched, it is money the order holds as any other.
    const cleared = fundsFrom(order, [{ ...debit, status: 'matched' } as Payment])
    expect([cleared.clearing, cleared.net, cleared.settled]).toEqual([0, 2_525_000, true])
    // A transfer received is to check, whatever else the order holds.
    const transfer = { ...line('incoming', 'received', 10_000, 10_000), method: 'transfer' }
    expect(fundsFrom(order, [transfer as Payment]).toCheck).toBe(10_000)
  })

  it('leaves out what was sent back, refunded at the end of the order, or cancelled', () => {
    const funds = fundsFrom(order, [
      line('incoming', 'rejected', 2_525_000, 2_000_000),
      line('incoming', 'refunded', 2_525_000, 2_525_000),
      line('incoming', 'cancelled', 2_525_000),
    ])
    expect([funds.matched, funds.toCheck, funds.refunded, funds.remainder]).toEqual([
      0, 0, 0, 2_525_000,
    ])
  })

  it('names a surplus on what is matched alone, and no remainder below zero', () => {
    const funds = fundsFrom(order, [
      line('incoming', 'matched', 2_525_000, 3_000_000),
      line('incoming', 'mismatch', 10_000, 10_000),
    ])
    expect([funds.surplus, funds.remainder, funds.settled]).toEqual([475_000, 0, false])
    // A surplus is not what the order asks, nothing left to check either.
    const over = fundsFrom(order, [line('incoming', 'matched', 2_525_000, 3_000_000)])
    expect([over.surplus, over.settled]).toEqual([475_000, false])
  })

  it('is never settled for an order with no amount', () => {
    expect(fundsFrom({ amount: null, entryFeeBp: 0 } as Subscription, []).settled).toBe(false)
  })
})

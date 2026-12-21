import { describe, expect, it } from 'vitest'
import type * as t from '../db/schema'
import { addBusinessDays, parisDay } from './calendar'
import { DEBIT_THRESHOLD_DEFAULT, debitAllowed, methodOf } from './debit'
import { CREDITOR_ID, chosenMethod, expectedOf } from './expected'

type Subscription = typeof t.subscription.$inferSelect

/** An order as the rules of the method read it: its channel, its amount and fee, its answers. */
const order = (
  over: Partial<Pick<Subscription, 'channel' | 'amount' | 'entryFeeBp' | 'answers'>> = {},
) =>
  ({
    channel: 'advised',
    amount: 2_500_000,
    entryFeeBp: 0,
    answers: {},
    reference: 'SOUS-3F9A1C2E',
    signedAt: new Date('2026-11-27T09:00:00Z'),
    ...over,
  }) as Subscription

/** A mandate in force, as the payment expected reads it. */
const MANDATE = {
  reference: 'DEMO-MANDAT-SOUS-3F9A1C2E',
  signedAt: new Date('2026-11-27T09:00:00Z'),
  creditorId: CREDITOR_ID,
}

describe('the method of an order (foundations 9)', () => {
  it('is the direct debit by default for a retail order, and the transfer the holder chose', () => {
    expect(DEBIT_THRESHOLD_DEFAULT).toBe(5_000_000)
    for (const channel of ['advised', 'direct'] as const) {
      expect(methodOf(order({ channel }), DEBIT_THRESHOLD_DEFAULT)).toBe('direct_debit')
    }
    const transfer = order({ answers: { paymentMethod: 'transfer' } })
    expect(methodOf(transfer, DEBIT_THRESHOLD_DEFAULT)).toBe('transfer')
    const debit = order({ answers: { paymentMethod: 'direct_debit' } })
    expect(methodOf(debit, DEBIT_THRESHOLD_DEFAULT)).toBe('direct_debit')
  })

  it('counts the entry fee in the total: a debit at the threshold, the transfer one cent over', () => {
    // 49 019.61 € and 2 % of fee: 50 000.00 € to pay.
    const at = order({ amount: 4_901_961, entryFeeBp: 200 })
    expect(debitAllowed(at, 5_000_000)).toBe(true)
    expect(methodOf(at, 5_000_000)).toBe('direct_debit')
    expect(debitAllowed(at, 4_999_999)).toBe(false)
    // Above it the transfer is the only method, whatever the holder chose.
    const chosen = order({
      amount: 4_901_961,
      entryFeeBp: 200,
      answers: { paymentMethod: 'direct_debit' },
    })
    expect(methodOf(chosen, 4_999_999)).toBe('transfer')
    // The fee alone passes it: the amount is under the threshold, the total is not.
    expect(debitAllowed(order({ amount: 4_950_000, entryFeeBp: 200 }), 5_000_000)).toBe(false)
  })

  it('is the transfer for every institutional subscription', () => {
    const institutional = order({
      channel: 'institutional',
      answers: { paymentMethod: 'direct_debit' },
    })
    expect(debitAllowed(institutional, DEBIT_THRESHOLD_DEFAULT)).toBe(false)
    expect(methodOf(institutional, DEBIT_THRESHOLD_DEFAULT)).toBe('transfer')
    // And the payment expected of it is a transfer, whatever its answers say.
    const expected = expectedOf(institutional, new Date('2026-11-27T09:00:00Z'), MANDATE)
    expect([expected.method, expected.mandate, expected.plannedOn]).toEqual([
      'transfer',
      null,
      null,
    ])
    expect(expected.dedicatedIban !== null).toBe(true)
  })

  it('reads only the two methods there are as a choice', () => {
    expect(chosenMethod({ answers: { paymentMethod: 'direct_debit' } })).toBe('direct_debit')
    expect(chosenMethod({ answers: { paymentMethod: 'transfer' } })).toBe('transfer')
    expect(chosenMethod({ answers: { paymentMethod: 'cheque' } })).toBeNull()
    expect(chosenMethod({ answers: {} })).toBeNull()
  })
})

describe('the payment expected of a direct debit', () => {
  it('has a mandate with a visibly fictitious creditor, a planned day and no IBAN', () => {
    // Approved on Friday 27 November 2026: planned two business days later, on Tuesday.
    const debit = order({ answers: { paymentMethod: 'direct_debit' } })
    const expected = expectedOf(debit, new Date('2026-11-27T10:00:00Z'), MANDATE)
    expect(expected).toEqual({
      expectedAmount: 2_500_000,
      method: 'direct_debit',
      mandate: {
        reference: 'DEMO-MANDAT-SOUS-3F9A1C2E',
        signedAt: '2026-11-27T09:00:00.000Z',
        creditorId: CREDITOR_ID,
      },
      dedicatedIban: null,
      plannedOn: '2026-12-01',
    })
    // With no mandate in force (the account of the file changed), the debit waits for one: it
    // names none and has no day.
    const waiting = expectedOf(debit, new Date('2026-11-27T10:00:00Z'), null)
    expect([waiting.method, waiting.mandate, waiting.plannedOn, waiting.dedicatedIban]).toEqual([
      'direct_debit',
      null,
      null,
      null,
    ])
  })

  it('leaves a transfer its IBAN, with no mandate and no planned day', () => {
    const expected = expectedOf(
      order({ answers: { paymentMethod: 'transfer' } }),
      new Date('2026-11-27T10:00:00Z'),
      MANDATE,
    )
    expect([expected.method, expected.mandate, expected.plannedOn]).toEqual([
      'transfer',
      null,
      null,
    ])
    expect(expected.dedicatedIban).toBe('FR00 0000 0000 0000 3F9A 1C2E 000')
    // No answer is no mandate accepted: the default is written at the signature, not here.
    expect(expectedOf(order(), new Date('2026-11-27T10:00:00Z'), MANDATE).method).toBe('transfer')
  })
})

describe('the days of the house', () => {
  it('are counted in Paris', () => {
    // 23:30 in London on a winter evening is already the next day in Paris.
    expect(parisDay(new Date('2026-11-27T23:30:00Z'))).toBe('2026-11-28')
    expect(parisDay(new Date('2026-11-27T22:30:00Z'))).toBe('2026-11-27')
    // In summer Paris is two hours ahead.
    expect(parisDay(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01')
  })

  it('skip Saturday and Sunday when business days are counted', () => {
    // Friday 27 November 2026.
    expect(addBusinessDays('2026-11-27', 1)).toBe('2026-11-30')
    expect(addBusinessDays('2026-11-27', 2)).toBe('2026-12-01')
    expect(addBusinessDays('2026-11-27', 5)).toBe('2026-12-04')
    // From a Saturday or a Sunday, the first business day is Monday.
    expect(addBusinessDays('2026-11-28', 1)).toBe('2026-11-30')
    expect(addBusinessDays('2026-11-29', 1)).toBe('2026-11-30')
    // Inside a week, and over the end of a year.
    expect(addBusinessDays('2026-11-23', 4)).toBe('2026-11-27')
    expect(addBusinessDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addBusinessDays('2026-11-27', 0)).toBe('2026-11-27')
  })
})

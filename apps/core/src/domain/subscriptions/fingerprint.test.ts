import { describe, expect, it } from 'vitest'
import { orderFingerprint, type Subscription } from './service'

/** What a signature covers: a change to any of these after signing asks for a new one. */
describe('the order’s fingerprint', () => {
  const order = {
    id: '00000000-0000-4000-8000-000000000001',
    holderId: '00000000-0000-4000-8000-000000000002',
    shareClassId: '00000000-0000-4000-8000-000000000003',
    amount: 2_500_000,
    entryFeeBp: 0,
    holdingForm: 'pure_registered',
    answers: { paymentMethod: 'transfer', originOfFunds: 'savings' },
    declarationsAccepted: ['risks'],
  } as unknown as Subscription
  it('changes with the amount, the fee, the holding form, the answers and the declarations', () => {
    const base = orderFingerprint(order)
    for (const change of [
      { amount: 3_000_000 },
      { entryFeeBp: 100 },
      { holdingForm: 'administered_registered' },
      { answers: { paymentMethod: 'transfer', originOfFunds: 'inheritance' } },
      { answers: { paymentMethod: 'transfer' } },
      { declarationsAccepted: [] },
    ]) {
      expect(
        orderFingerprint({ ...order, ...change } as Subscription),
        JSON.stringify(change),
      ).not.toBe(base)
    }
    expect(orderFingerprint({ ...order })).toBe(base)
  })

  it('does not change with the method to pay, which a signed order may leave (foundations 9)', () => {
    const base = orderFingerprint(order)
    for (const answers of [
      { paymentMethod: 'direct_debit', originOfFunds: 'savings' },
      { originOfFunds: 'savings' },
    ]) {
      expect(orderFingerprint({ ...order, answers } as Subscription), JSON.stringify(answers)).toBe(
        base,
      )
    }
  })
})

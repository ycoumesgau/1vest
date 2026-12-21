import { describe, expect, it } from 'vitest'
import type { Subscription } from './core'
import { settlementSwitch } from './debit-offer'

const method = (over: Partial<Subscription['paymentMethod']>): Subscription['paymentMethod'] => ({
  method: 'transfer',
  directDebitOffered: false,
  threshold: 10_000_000,
  mandate: null,
  mandateToSign: false,
  debitWaits: null,
  ...over,
})
const at = (m: Subscription['paymentMethod'], over: Record<string, unknown> = {}) =>
  settlementSwitch({
    role: 'signatory',
    expected: true,
    debit: false,
    partial: false,
    total: 2_500_000,
    method: m,
    ...over,
  })

describe('« Régler par prélèvement » before the click (D1 suite v10, #897)', () => {
  it('opens the debit where core offers it', () => {
    expect(at(method({ directDebitOffered: true }))).toEqual({ to: 'direct_debit', off: null })
  })

  it('keeps it inactive, with why, while the account is in review or missing', () => {
    const since = '2026-12-01T09:00:00Z'
    expect(at(method({ debitWaits: { reason: 'account_in_review', since } }))).toEqual({
      to: 'direct_debit',
      off: { kind: 'review', since },
    })
    expect(at(method({ debitWaits: { reason: 'account_with_update' } }))).toEqual({
      to: 'direct_debit',
      off: { kind: 'update' },
    })
    expect(at(method({ debitWaits: { reason: 'no_bank_account' } }))).toEqual({
      to: 'direct_debit',
      off: { kind: 'none' },
    })
  })

  it('offers no debit core would not take: above the threshold, a remainder, nothing waiting', () => {
    const waits = method({ debitWaits: { reason: 'no_bank_account' } })
    expect(at(waits, { total: 20_000_000 }).to).toBe(null)
    expect(at(waits, { partial: true }).to).toBe(null)
    expect(at(method({})).to).toBe(null)
  })

  it('goes back to the transfer from a debit, and changes nothing once paid', () => {
    expect(at(method({}), { debit: true })).toEqual({ to: 'transfer', off: null })
    expect(at(method({ directDebitOffered: true }), { expected: false }).to).toBe(null)
  })

  it('offers no change to whom does not sign for the holder: core refuses them', () => {
    for (const role of ['viewer', 'preparer', null]) {
      expect(at(method({ directDebitOffered: true }), { role })).toEqual({ to: null, off: null })
      expect(at(method({}), { role, debit: true }).to).toBe(null)
    }
  })
})

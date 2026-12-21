import { describe, expect, it } from 'vitest'
import type { Subscription } from './core'
import { askable, mandateSignedWith, signsMandate } from './orders'

const mandate = (signedAt: string) => ({
  reference: 'DEMO-MANDAT-1',
  signedAt,
  creditorId: 'FR00ZZZDEMO00',
  accountHolder: 'Camille Vasseur',
  ibanLast4: '0000',
})
const order = (method: string, held: ReturnType<typeof mandate> | null, signedAt: string | null) =>
  ({
    signedAt,
    paymentMethod: { method, mandate: held, mandateToSign: false },
  }) as unknown as Subscription

describe('INV-54 and INV-55 the mandate signed with the form', () => {
  it('shows the mandate to sign on a first signature by debit, though core says none waits', () => {
    expect(signsMandate(order('direct_debit', null, null))).toBe(true)
  })

  it('shows none by transfer, nor when a mandate is already in force', () => {
    expect(signsMandate(order('transfer', null, null))).toBe(false)
    expect(signsMandate(order('direct_debit', mandate('2026-11-20T09:00:00Z'), null))).toBe(false)
  })

  it('stamps only a mandate signed in the same act as the form', () => {
    const at = '2026-11-29T10:00:00.000Z'
    expect(mandateSignedWith(order('direct_debit', mandate(at), at))).not.toBeNull()
    expect(mandateSignedWith(order('direct_debit', mandate('2026-11-20T09:00:00Z'), at))).toBeNull()
  })
})

describe('INV-52 « Demander une modification »', () => {
  it('is offered only where core opens ask_change', () => {
    expect(askable({ actions: ['sign', 'ask_change'] })).toBe(true)
    expect(askable({ actions: ['sign'] })).toBe(false)
    expect(askable({ actions: [] })).toBe(false)
  })
})

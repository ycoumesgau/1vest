// The role each page of lot D acts on is read in the function it calls, from `core`'s grants
// (#897): a page cannot pass another one. A reader or a preparer gets no change of method, no
// confirmation of a prepared request, and no « Faire la mise à jour ».
import { describe, expect, it, vi } from 'vitest'
import type { Subscription } from './core'

const who = vi.hoisted(() => ({ role: 'signatory' as string | null }))
vi.mock('./core', () => ({ holderRole: async () => who.role }))

const { settlementSwitchFor } = await import('./debit-offer')
const { signSuspendedFor } = await import('./sign-suspended')
const { readerOf } = await import('./viewer')

const method = {
  method: 'transfer',
  directDebitOffered: true,
  threshold: 10_000_000,
  mandate: null,
  mandateToSign: false,
  debitWaits: null,
} as Subscription['paymentMethod']
const order = { expected: true, debit: false, partial: false, total: 2_500_000, method }
const camille = {
  type: 'person' as const,
  person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
}
const restricted = { status: 'restricted', update: null }

describe('the session’s role, read where it decides (#897)', () => {
  it('a signatory changes the method, confirms, and is offered the update', async () => {
    who.role = 'signatory'
    expect((await settlementSwitchFor(order)).to).toBe('direct_debit')
    expect(await readerOf(camille)).toBe(null)
    expect((await signSuspendedFor(restricted, camille))?.updates).toBe(true)
  })

  it('a reader or a preparer is offered none of them', async () => {
    for (const role of ['viewer', 'preparer']) {
      who.role = role
      expect((await settlementSwitchFor(order)).to).toBe(null)
      expect((await readerOf(camille))?.name).toBe('Camille Vasseur')
      expect((await signSuspendedFor(restricted, camille))?.updates).toBe(false)
    }
  })
})

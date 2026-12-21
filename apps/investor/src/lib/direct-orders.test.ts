// INV-03 « Si vous acceptez » and INV-102 « Mon conseiller »: her switch for the orders she made
// alone. A signed direct order is the middle office's to review, no longer hers to act on: read
// among what she holds now (`owned`), it was missing, and so was the switch (J4, 8 December).
import { describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({
  all: [] as { channel: string }[],
  owned: [] as { channel: string }[],
}))
vi.mock('./core', () => ({
  api: { subscriptions: async (owned = false) => (owned ? read.owned : read.all) },
}))

const { subscribedAlone } = await import('./direct-orders')

describe('whether she subscribed on her own', () => {
  it('reads every order she sees, the ones under review included', async () => {
    read.all = [{ channel: 'advised' }, { channel: 'direct' }]
    read.owned = []
    expect(await subscribedAlone()).toBe(true)
    read.all = [{ channel: 'advised' }]
    read.owned = [{ channel: 'advised' }]
    expect(await subscribedAlone()).toBe(false)
  })
})

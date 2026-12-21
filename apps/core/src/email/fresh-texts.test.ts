import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Deliver } from '../domain/outbox/delivery'

const order: string[] = []
let release = () => {}
vi.mock('../cms/texts/load', () => ({
  freshTexts: vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = () => {
          order.push('texts')
          resolve()
        }
      }),
  ),
}))
vi.mock('./deliver', async (actual) => ({
  ...(await actual<typeof import('./deliver')>()),
  makeDeliver: () => async () => {
    order.push('written')
    return { status: 'sent' as const }
  },
}))
// Either run hands each message to the delivery it is given: after a write, and the back
// office's (`runDelivery`, which takes `deliver()` from its route).
vi.mock('../domain/outbox/delivery', () => ({
  deliverPending: vi.fn(async (_db: unknown, deliver: Deliver) => {
    await deliver({ channel: 'email' } as never)
    return { sent: 1, held: 0, failed: 0, retried: 0, deferred: 0 }
  }),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  order.length = 0
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))

describe('the delivery of a message', () => {
  it('reads the replaced texts before it writes the e-mail (foundations 2)', async () => {
    const { deliver } = await import('./index')
    const sending = deliver({} as never)({ channel: 'email' } as never)
    await settle()
    // Nothing is written while the texts are being read.
    expect(order).toEqual([])
    release()
    await sending
    expect(order).toEqual(['texts', 'written'])
  })

  it('does the same in the run after a write', async () => {
    vi.stubEnv('AUTH_SECRET', 's'.repeat(40))
    const { deliverOutbox } = await import('./index')
    const run = deliverOutbox({} as never)
    await settle()
    expect(order).toEqual([])
    release()
    await run
    expect(order).toEqual(['texts', 'written'])
  })
})

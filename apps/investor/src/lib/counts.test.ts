// Portefeuille's « Opérations » tab reads the menu's counts (D1 v276, #774): a refusal, a failure
// of `core` or of the call, or an answer without sections leaves the count out, never the page in
// error.
import { beforeEach, describe, expect, it, vi } from 'vitest'

let answer: () => Promise<Response> = async () => new Response('{}')
vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't', ip: '127.0.0.1' }),
  callCore: async () => answer(),
}))

const { api } = await import('./core')

beforeEach(() => {
  answer = async () => new Response('{}')
})

describe('the menu’s counts, as the « Opérations » tab reads them', () => {
  it('gives what waits under « Portefeuille »', async () => {
    const sections = { portfolio: { kinds: { 'redemption.awaiting_confirmation': 1 } } }
    answer = async () => Response.json({ sections, unread: 0 })
    expect((await api.counts())?.sections).toEqual(sections)
  })

  it('is null on a refusal, a failure of core or a call that fails', async () => {
    for (const status of [401, 404, 500, 503]) {
      answer = async () => new Response('{}', { status })
      expect(await api.counts()).toBeNull()
    }
    answer = async () => {
      throw new Error('connection reset')
    }
    expect(await api.counts()).toBeNull()
  })
})

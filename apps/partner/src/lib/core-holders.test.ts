// PAR-20's head (D2 v210): the partner's client carries core's counts of persons and households
// from the page it reads, never one for the other, nor a zero for a missing count.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async () => {
    const page = { inScope: 16, people: 14, households: 12, total: 16, items: [], next: null }
    return new Response(JSON.stringify(page), { status: 200 })
  },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: vi.fn() }),
  headers: async () => new Headers(),
}))

const { partner } = await import('./core')

describe('the clients of PAR-20', () => {
  it('reads the holders, the persons and their households as core counts them', async () => {
    expect(await partner.holders({})).toEqual({
      inScope: 16,
      people: 14,
      households: 12,
      items: [],
    })
  })
})

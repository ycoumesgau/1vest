import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { askIntroduction, showDirectOrders } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

describe('INV-102 as sent to core', () => {
  it('saves her switch on her holder, and nothing for an id that is not one', async () => {
    expect(await showDirectOrders('h-1', true)).toEqual({ ok: true })
    expect(writes).toEqual([
      { path: 'holders/h-1/actions/show-direct-orders', body: { shown: true } },
    ])
    expect(await showDirectOrders('../x', true)).toEqual({ ok: false })
    answer = { status: 404, body: {} }
    expect(await showDirectOrders('h-1', false)).toEqual({ ok: false, status: 404 })
    expect(writes.length).toBe(2)
  })

  it('asks for an adviser with the fund looked at, or none, and reads the address', async () => {
    answer = { status: 201, body: { id: 'r-1', to: 'ines.kervella@exemple.fr' } }
    expect(await askIntroduction('fund-1')).toEqual({ ok: true, to: 'ines.kervella@exemple.fr' })
    answer = { status: 200, body: { id: 'r-1', to: 'ines.kervella@exemple.fr' } }
    expect(await askIntroduction()).toEqual({ ok: true, to: 'ines.kervella@exemple.fr' })
    // Strict: a `fundId` key left undefined is not an empty body.
    expect(writes).toStrictEqual([
      { path: 'adviser-requests', body: { fundId: 'fund-1' } },
      { path: 'adviser-requests', body: {} },
    ])
    answer = { status: 400, body: { error: 'invalid' } }
    expect(await askIntroduction()).toEqual({ ok: false, status: 400 })
    // A fund id that is not one is never sent.
    expect(await askIntroduction('../funds')).toEqual({ ok: false })
    expect(writes.length).toBe(3)
  })
})

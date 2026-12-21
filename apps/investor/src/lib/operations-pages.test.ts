// INV-23 « Opérations »: every line, as `core` serves them, 100 at most a page (ADR
// `2026-11-30-operations-and-bank-account.md`), its cursor in `next`.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: Record<string, unknown>[] = []
let pages: { items: { id: string }[]; next: string | null }[] = []
vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't', ip: '127.0.0.1' }),
  callCore: async (_path: string, options: { query: Record<string, unknown> }) => {
    calls.push(options.query)
    const page = pages.shift()
    return new Response(JSON.stringify({ ...page, filters: { funds: [] } }), {
      status: page ? 200 : 404,
    })
  },
}))

const { api, OPERATIONS_PAGES } = await import('./core')

beforeEach(() => {
  calls.length = 0
})

describe('INV-23 read page after page', () => {
  it('asks 100 lines at a time and follows the cursor to the end', async () => {
    pages = [
      { items: [{ id: 'a' }], next: 'c1' },
      { items: [{ id: 'b' }], next: 'c2' },
      { items: [{ id: 'c' }], next: null },
    ]
    const read = await api.operations('h-1', { fund: 'f-1' })
    expect(read?.items.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(read?.next).toBeNull()
    expect(calls).toStrictEqual([
      { fund: 'f-1', limit: '100' },
      { fund: 'f-1', limit: '100', cursor: 'c1' },
      { fund: 'f-1', limit: '100', cursor: 'c2' },
    ])
  })

  it('reads nothing rather than a list cut short when a later page is refused', async () => {
    pages = [{ items: [{ id: 'a' }], next: 'c1' }]
    expect(await api.operations('h-1', {})).toBeNull()
    expect(calls).toHaveLength(2)
  })

  it('stops at its cap, `next` still set', async () => {
    pages = Array.from({ length: OPERATIONS_PAGES + 5 }, (_, n) => ({
      items: [{ id: String(n) }],
      next: `c${n}`,
    }))
    const read = await api.operations('h-1', {})
    expect(calls).toHaveLength(OPERATIONS_PAGES)
    expect(read?.items).toHaveLength(OPERATIONS_PAGES)
    expect(read?.next).toBe(`c${OPERATIONS_PAGES - 1}`)
  })
})

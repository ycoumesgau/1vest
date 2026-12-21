import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded.
const writes: { path: string; body: unknown; method?: string }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', async () => ({
  api: {},
  at: (parts: TemplateStringsArray, ...ids: string[]) =>
    parts.reduce((path, part, i) => path + (i > 0 ? ids[i - 1] : '') + part, ''),
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/code-issued', () => ({}))

const { saveAmount } = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

describe('INV-52 « Montant investi » as sent to core (D1 `Montant`, v236)', () => {
  it('sends the amount in cents, and only a whole positive number of cents', async () => {
    expect(await saveAmount('o1', 2_000_000)).toEqual({ ok: true })
    expect(writes).toEqual([
      { path: 'subscriptions/o1', body: { amount: 2_000_000 }, method: 'PATCH' },
    ])
    for (const amount of [0, -5, 12.5, Number.NaN, 2 ** 53, '2000000', null]) {
      expect(await saveAmount('o1', amount)).toMatchObject({
        ok: false,
        fields: { amount: 'invalid' },
      })
    }
    expect(writes.length).toBe(1)
  })

  it('keeps core’s refusal, under the class’s minimum', async () => {
    answer = { status: 422, body: { fields: { amount: 'below_minimum' } } }
    expect(await saveAmount('o1', 100)).toMatchObject({
      ok: false,
      fields: { amount: 'below_minimum' },
    })
  })
})

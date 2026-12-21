import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: the request written is recorded and answers what the test set.
const writes: { path: string; body: unknown; method?: string }[] = []
let answer: { status: number; body: Record<string, unknown> | null } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
}))

const { acknowledgeTest, saveTestDraft, takeTest } = await import('./test-actions')

beforeEach(() => {
  writes.length = 0
})

describe('saveTestDraft (core appropriateness/draft)', () => {
  it('puts the answer chosen, by its code, and reads the time core kept it', async () => {
    answer = { status: 200, body: { answers: {}, savedAt: '2026-11-30T10:12:00.000Z' } }
    const kept = await saveTestDraft('s-1', { E1: ['shares'], K2: null })
    expect(kept).toEqual({ ok: true, savedAt: '2026-11-30T10:12:00.000Z' })
    expect(writes).toEqual([
      {
        path: 'subscriptions/s-1/appropriateness/draft',
        body: { answers: { E1: ['shares'], K2: null } },
        method: 'PUT',
      },
    ])
  })

  it('sends no code but a question’s, and nothing at all when none is left', async () => {
    answer = { status: 200, body: { savedAt: '2026-11-30T10:12:00.000Z' } }
    await saveTestDraft('s-1', { E2: '0', K9: 'a', __proto__x: 'b' })
    expect(writes[0]?.body).toEqual({ answers: { E2: '0' } })
    writes.length = 0
    expect(await saveTestDraft('s-1', { E9: 'a' })).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })

  it('any other answer leaves the time as it was: the route not served yet, a closed order', async () => {
    answer = { status: 404, body: null }
    expect(await saveTestDraft('s-1', { O1: 'yes' })).toEqual({ ok: false })
    answer = { status: 200, body: {} }
    expect(await saveTestDraft('s-1', { O1: 'yes' })).toEqual({ ok: false })
    // Only a 200 is kept, whatever its body holds.
    answer = { status: 409, body: { error: 'wrong_status', savedAt: '2026-11-30T10:12:00.000Z' } }
    expect(await saveTestDraft('s-1', { O1: 'yes' })).toEqual({ ok: false })
  })

  it('refuses an order id that is not one', async () => {
    expect(await saveTestDraft('../me', { O1: 'yes' })).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })
})

describe('takeTest (INV-46 « Voir le résultat »)', () => {
  it('posts the answers and takes only a 201 as the result', async () => {
    answer = { status: 201, body: {} }
    expect(await takeTest('s-1', { K1: 'a' })).toEqual({ ok: true })
    expect(writes).toEqual([
      { path: 'subscriptions/s-1/appropriateness', body: { K1: 'a' }, method: undefined },
    ])
    answer = { status: 200, body: {} }
    expect(await takeTest('s-1', { K1: 'a' })).toEqual({ ok: false, fields: undefined })
  })

  it('reads a 409 as no attempt open now, and a 400 by its fields', async () => {
    answer = { status: 409, body: { error: 'house_refusal' } }
    expect(await takeTest('s-1', { K1: 'a' })).toEqual({ ok: false, closed: true })
    answer = { status: 400, body: { fields: { K2: 'required' } } }
    expect(await takeTest('s-1', { K1: 'a' })).toEqual({ ok: false, fields: { K2: 'required' } })
  })

  it('refuses an order id that is not one', async () => {
    expect(await takeTest('../me', { K1: 'a' })).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })
})

describe('acknowledgeTest (INV-47, her statement under a warning)', () => {
  it('records it on a 200 only, and refuses an order id that is not one', async () => {
    answer = { status: 200, body: {} }
    expect(await acknowledgeTest('s-1')).toEqual({ ok: true })
    expect(writes[0]?.path).toBe('subscriptions/s-1/appropriateness/acknowledge')
    answer = { status: 201, body: {} }
    expect(await acknowledgeTest('s-1')).toEqual({ ok: false })
    writes.length = 0
    expect(await acknowledgeTest('s/1')).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })
})

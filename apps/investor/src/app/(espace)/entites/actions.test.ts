import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for (INV-71's update routes): each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { askEntityUpdateCode, confirmEntityCard, openEntityUpdate, sendEntityUpdate } = await import(
  './actions'
)

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

describe('INV-71 an entity’s update, as sent to core', () => {
  it('opens the update and confirms a card by their routes', async () => {
    expect(await openEntityUpdate('h-1')).toEqual({ ok: true })
    expect(await confirmEntityCard('h-1', 'tax')).toEqual({ ok: true })
    expect(writes.map((w) => w.path)).toEqual([
      'holders/h-1/entity-file/update',
      'holders/h-1/entity-file/update/sections/tax/confirm',
    ])
  })

  it('refuses an id or a card it does not know, without calling core', async () => {
    expect(await openEntityUpdate('../files')).toEqual({ ok: false })
    expect(
      await confirmEntityCard('h-1', 'bank' as Parameters<typeof confirmEntityCard>[1]),
    ).toEqual({ ok: false })
    expect(await sendEntityUpdate('h-1', '12a456')).toEqual({
      ok: false,
      refusal: { kind: 'code', reason: 'invalid' },
    })
    expect(writes).toEqual([])
  })

  it('sends by the e-mail code only, and reads core’s answer', async () => {
    answer = { status: 200, body: { status: 'in_review', sentAt: '2026-12-14T09:00:00.000Z' } }
    expect(await sendEntityUpdate('h-1', '123456')).toEqual({
      ok: true,
      sentAt: '2026-12-14T09:00:00.000Z',
    })
    expect(writes).toEqual([
      {
        path: 'holders/h-1/entity-file/update/send',
        body: { method: 'email_code', code: '123456' },
      },
    ])
  })

  it('says the code’s states, the hour’s cap and a file that moved on', async () => {
    answer = { status: 400, body: { fields: { code: 'attempts' } } }
    expect(await sendEntityUpdate('h-1', '123456')).toEqual({
      ok: false,
      refusal: { kind: 'code', reason: 'attempts' },
    })
    answer = { status: 429, body: {} }
    expect(await askEntityUpdateCode('h-1')).toEqual({ ok: false, refusal: { kind: 'too_many' } })
    answer = { status: 409, body: { gate: 'cards_to_confirm' } }
    expect(await askEntityUpdateCode('h-1')).toEqual({ ok: false, refusal: { kind: 'changed' } })
    answer = { status: 201, body: { to: 'h•••@x.test' } }
    expect(await askEntityUpdateCode('h-1')).toMatchObject({ ok: true, to: 'h•••@x.test' })
  })
})

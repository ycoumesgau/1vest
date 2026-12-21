import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: the request written is recorded and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> | null } = { status: 201, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { requestContact } = await import('./contact-actions')

beforeEach(() => {
  writes.length = 0
})

describe('requestContact (core request-contact)', () => {
  it('sends the case, the channel and her message trimmed, and reads when it was sent', async () => {
    answer = { status: 201, body: { taskId: 't1', requestedAt: '2026-11-25T10:20:00.000Z' } }
    const done = await requestContact('h-1', 'not_suitable', {
      channel: 'phone',
      message: '  Une question  ',
    })
    expect(done).toEqual({ ok: true, at: '2026-11-25T10:20:00.000Z' })
    expect(writes).toEqual([
      {
        path: 'holders/h-1/actions/request-contact',
        body: { case: 'not_suitable', channel: 'phone', message: 'Une question' },
      },
    ])
  })

  it('no message, no field', async () => {
    answer = { status: 201, body: { requestedAt: '2026-11-25T10:20:00.000Z' } }
    await requestContact('h-1', 'not_suitable', { channel: 'email', message: '   ' })
    expect(writes[0]?.body).toEqual({ case: 'not_suitable', channel: 'email' })
  })

  it('a 409 names the request still open when core gives it', async () => {
    answer = {
      status: 409,
      body: {
        error: 'wrong_status',
        status: 'contact_requested',
        request: { requestedAt: '2026-11-24T08:00:00.000Z', channel: 'email' },
      },
    }
    expect(await requestContact('h-1', 'not_suitable', { channel: 'phone', message: '' })).toEqual({
      ok: false,
      error: 'contact_requested',
      open: { requestedAt: '2026-11-24T08:00:00.000Z', channel: 'email' },
    })
    answer = { status: 409, body: { error: 'wrong_status', status: 'contact_requested' } }
    expect(await requestContact('h-1', 'not_suitable', { channel: 'phone', message: '' })).toEqual({
      ok: false,
      error: 'contact_requested',
    })
  })

  it('no phone, a failure, and nothing sent for an id or a case it does not know', async () => {
    answer = { status: 400, body: { error: 'invalid', fields: { channel: 'no_phone' } } }
    expect(await requestContact('h-1', 'not_suitable', { channel: 'phone', message: '' })).toEqual({
      ok: false,
      error: 'no_phone',
    })
    answer = { status: 500, body: null }
    expect((await requestContact('h-1', 'transfer', { channel: 'email', message: '' })).ok).toBe(
      false,
    )
    // #897 lot E: a refusal gives its status back, which the box says in its own words.
    answer = { status: 403, body: { error: 'forbidden' } }
    expect(await requestContact('h-1', 'transfer', { channel: 'email', message: '' })).toEqual({
      ok: false,
      error: 'failed',
      status: 403,
    })
    writes.length = 0
    await requestContact('h/../x', 'not_suitable', { channel: 'email', message: '' })
    await requestContact('h-1', 'trust' as never, { channel: 'email', message: '' })
    await requestContact('h-1', 'not_suitable', { channel: 'fax' as never, message: '' })
    expect(writes.length).toBe(0)
  })
})

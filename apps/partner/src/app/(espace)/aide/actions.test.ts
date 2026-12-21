import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
vi.mock('../../../lib/core', () => ({
  partner: {
    contactUpload: async (body: unknown) => {
      writes.push({ path: 'contact-requests/uploads', body })
      return answer
    },
    contactRequest: async (body: unknown) => {
      writes.push({ path: 'contact-requests', body })
      return answer
    },
  },
}))

const { prepareAttachment, sendRequest } = await import('./actions')
const ORDER = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const SENT = {
  reference: 'DEM-2026-00043',
  createdAt: '2026-12-15T09:14:00.000Z',
  subject: 'subscription',
  message: 'Bonjour',
  attachment: null,
}

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
})

describe('PAR-80-aide as sent to core', () => {
  it('signs an attachment of a document’s types and size only', async () => {
    answer = { status: 201, body: { key: 'contact-requests/u/k', url: 'https://bucket/x' } }
    expect(await prepareAttachment({ mimeType: 'application/pdf', sizeBytes: 10 })).toEqual({
      ok: true,
      key: 'contact-requests/u/k',
      url: 'https://bucket/x',
    })
    expect(await prepareAttachment({ mimeType: 'text/html', sizeBytes: 10 })).toEqual({
      ok: false,
      refused: true,
    })
    expect(writes).toHaveLength(1)
    answer = { status: 429, body: { error: 'daily_cap' } }
    expect(await prepareAttachment({ mimeType: 'image/png', sizeBytes: 3 })).toEqual({
      ok: false,
      capped: true,
    })
  })

  it('names the subscription as `subscriptionId`, the client as `clientId`', async () => {
    answer = { status: 201, body: SENT }
    expect(
      await sendRequest({ subject: 'subscription', message: 'Bonjour', about: ORDER }),
    ).toEqual({ ok: true, sent: SENT })
    await sendRequest({ subject: 'client', message: 'Bonjour', about: ORDER })
    await sendRequest({ subject: 'fund', message: 'Bonjour', about: null })
    expect(writes.map((w) => w.body)).toEqual([
      { subject: 'subscription', message: 'Bonjour', subscriptionId: ORDER },
      { subject: 'client', message: 'Bonjour', clientId: ORDER },
      { subject: 'fund', message: 'Bonjour' },
    ])
  })

  it('sends nothing that names what its subject cannot, or no id', async () => {
    for (const input of [
      { subject: 'fund', message: 'x', about: ORDER },
      { subject: 'subscription', message: 'x', about: '../firm' },
    ])
      expect(await sendRequest(input)).toEqual({ ok: false, error: 'down' })
    expect(writes).toHaveLength(0)
  })

  it('reads core’s refusals as the form shows them', async () => {
    answer = { status: 400, body: { error: 'invalid', fields: { subscriptionId: 'unknown' } } }
    expect(await sendRequest({ subject: 'subscription', message: 'x', about: ORDER })).toEqual({
      ok: false,
      error: 'fields',
      fields: { subscriptionId: 'unknown' },
    })
    answer = { status: 429, body: { error: 'daily_cap' } }
    expect(await sendRequest({ subject: 'other', message: 'x' })).toEqual({
      ok: false,
      error: 'capped',
    })
    answer = { status: 502, body: {} }
    expect(await sendRequest({ subject: 'other', message: 'x' })).toEqual({
      ok: false,
      error: 'down',
    })
  })
})

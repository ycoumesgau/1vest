import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 201, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[0-9a-f-]{36}$/,
  write: async (path: string, body: unknown) => {
    writes.push({ path, body })
    return answer
  },
}))

const { prepareAttachment, sendRequest } = await import('./actions')
const GROUP = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'

beforeEach(() => {
  writes.length = 0
  answer = { status: 201, body: {} }
})

describe('INV-105 as sent to core', () => {
  it('signs an attachment of a document’s types and size only', async () => {
    answer = { status: 201, body: { key: 'contact-requests/u/k', url: 'https://bucket/x' } }
    expect(await prepareAttachment({ mimeType: 'application/pdf', sizeBytes: 10 })).toEqual({
      ok: true,
      key: 'contact-requests/u/k',
      url: 'https://bucket/x',
    })
    expect(writes).toEqual([
      { path: 'contact-requests/uploads', body: { mimeType: 'application/pdf', sizeBytes: 10 } },
    ])
    // A file core would not take is refused, not an outage (v281, #803 point 7).
    for (const file of [
      { mimeType: 'text/html', sizeBytes: 10 },
      { mimeType: 'image/png', sizeBytes: 20 * 1024 * 1024 + 1 },
      { mimeType: 'application/pdf', sizeBytes: 0 },
    ])
      expect(await prepareAttachment(file)).toEqual({ ok: false, refused: true })
    expect(writes.length).toBe(1)
    answer = { status: 400, body: { error: 'invalid', fields: { sizeBytes: 'invalid' } } }
    expect(await prepareAttachment({ mimeType: 'image/png', sizeBytes: 3 })).toEqual({
      ok: false,
      refused: true,
    })
    answer = { status: 503, body: { error: 'unavailable' } }
    expect(await prepareAttachment({ mimeType: 'image/png', sizeBytes: 3 })).toEqual({ ok: false })
    answer = { status: 429, body: { error: 'daily_cap', feature: 'uploads' } }
    expect(await prepareAttachment({ mimeType: 'image/png', sizeBytes: 3 })).toEqual({
      ok: false,
      capped: true,
    })
  })

  it('sends the request, « Au nom de » and the attachment only when given', async () => {
    answer = {
      status: 201,
      body: {
        id: 'r',
        reference: 'DEM-2026-00017',
        createdAt: '2026-12-01T09:42:00.000Z',
        subject: 'portfolio_documents',
        message: 'Bonjour',
        attachment: { name: 'releve-titres.pdf', mimeType: 'application/pdf', sizeBytes: 3 },
      },
    }
    expect(await sendRequest({ subject: 'portfolio_documents', message: 'Bonjour' })).toEqual({
      ok: true,
      sent: {
        reference: 'DEM-2026-00017',
        createdAt: '2026-12-01T09:42:00.000Z',
        subject: 'portfolio_documents',
        message: 'Bonjour',
        attachment: { name: 'releve-titres.pdf' },
      },
    })
    await sendRequest({
      subject: 'team_rights',
      message: 'x',
      onBehalfOf: GROUP,
      attachment: { key: 'k', name: 'n.pdf', mimeType: 'application/pdf' },
    })
    expect(writes).toStrictEqual([
      { path: 'contact-requests', body: { subject: 'portfolio_documents', message: 'Bonjour' } },
      {
        path: 'contact-requests',
        body: {
          subject: 'team_rights',
          message: 'x',
          onBehalfOf: GROUP,
          attachment: { key: 'k', name: 'n.pdf', mimeType: 'application/pdf' },
        },
      },
    ])
    // An « Au nom de » that is not an id is never sent.
    expect(await sendRequest({ subject: 'other', message: 'x', onBehalfOf: '../x' })).toEqual({
      ok: false,
      error: 'down',
    })
    expect(writes.length).toBe(2)
  })

  it('names a refused field, the day’s limit, and anything else as down', async () => {
    answer = { status: 400, body: { error: 'invalid', fields: { message: 'required' } } }
    expect(await sendRequest({ subject: 'other', message: '' })).toEqual({
      ok: false,
      error: 'fields',
      fields: { message: 'required' },
    })
    answer = { status: 429, body: { error: 'daily_cap', feature: 'contact_requests' } }
    expect(await sendRequest({ subject: 'other', message: 'x' })).toEqual({
      ok: false,
      error: 'capped',
    })
    for (const status of [500, 503, 403, 201]) {
      answer = { status, body: {} }
      expect(await sendRequest({ subject: 'other', message: 'x' })).toEqual({
        ok: false,
        error: 'down',
      })
    }
  })
})

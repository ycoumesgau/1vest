import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { rest: string; body?: unknown }[] = []
let status = 201
let body: Record<string, unknown> = {}
vi.mock('@/lib/capture', () => ({
  CAPTURE_TOKEN: /^[A-Za-z0-9_-]{43}$/,
  prepareCapturePhoto: async (_t: string, photo: unknown) => {
    calls.push({ rest: '/uploads', body: photo })
    return { status, body }
  },
  sendCapturePhoto: async (_t: string, replaces?: string) => {
    calls.push({ rest: '/document', body: replaces })
    return { status, body }
  },
  finishCapture: async () => {
    calls.push({ rest: '/done' })
    return { status, body }
  },
}))

const { preparePhoto, sendPhoto, finishPhotos } = await import('./actions')
const TOKEN = 'b'.repeat(43)
const UUID = '6f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'

beforeEach(() => {
  calls.length = 0
  status = 201
  body = {}
})

describe('the phone page’s actions (MOB-06)', () => {
  it('sends nothing to core for a token, a type or a replaced photo out of shape', async () => {
    expect(await preparePhoto('short', { mimeType: 'image/jpeg', sizeBytes: 1 })).toEqual({
      ok: false,
      gone: false,
    })
    expect(await preparePhoto(TOKEN, { mimeType: 'image/gif', sizeBytes: 1 })).toEqual({
      ok: false,
      gone: false,
    })
    expect(await preparePhoto(TOKEN, { mimeType: 'image/jpeg', sizeBytes: Number.NaN })).toEqual({
      ok: false,
      gone: false,
    })
    expect(await sendPhoto('../x')).toEqual({ ok: false, gone: true })
    expect(calls).toEqual([])
    body = { url: 'https://bucket.example/k' }
    await preparePhoto(TOKEN, { mimeType: 'image/png', sizeBytes: 3, replaces: 'nope' })
    expect(calls).toEqual([{ rest: '/uploads', body: { mimeType: 'image/png', sizeBytes: 3 } }])
  })

  it('carries a photo taken again, and says a link gone apart from a refusal', async () => {
    body = { url: 'https://bucket.example/k' }
    expect(
      await preparePhoto(TOKEN, { mimeType: 'image/jpeg', sizeBytes: 3, replaces: UUID }),
    ).toEqual({ ok: true, url: 'https://bucket.example/k' })
    expect(calls.at(-1)?.body).toEqual({ mimeType: 'image/jpeg', sizeBytes: 3, replaces: UUID })
    body = { documentId: UUID, photos: 2 }
    expect(await sendPhoto(TOKEN, UUID)).toEqual({ ok: true, documentId: UUID, photos: 2 })
    status = 404
    expect(await sendPhoto(TOKEN)).toEqual({ ok: false, gone: true })
    status = 400
    expect(await sendPhoto(TOKEN)).toEqual({ ok: false, gone: false })
    status = 200
    expect(await finishPhotos(TOKEN)).toEqual({ ok: true })
  })
})

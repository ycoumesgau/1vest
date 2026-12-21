// MOB-06's phone page calls `core`'s anonymous capture routes: the token, checked before any
// call, is the only key; the phone's session, even present, is never read nor forwarded.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { path: string; options: Record<string, unknown> }[] = []
let status = 200
let body = '{}'
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': 'Phone', 'x-forwarded-for': '203.0.113.9' }),
  cookies: async () => ({ get: () => ({ value: 'a-session-of-the-phone' }) }),
}))
vi.mock('@1vest/portal/server', async (original) => ({
  ...(await original<typeof import('@1vest/portal/server')>()),
  callCore: async (path: string, options: Record<string, unknown>) => {
    calls.push({ path, options })
    return new Response(body, { status })
  },
}))

const { openCapture, prepareCapturePhoto, finishCapture } = await import('./capture')
const TOKEN = 'c'.repeat(43)

beforeEach(() => {
  calls.length = 0
  status = 200
  body = '{}'
})

describe('the capture routes of core, from the phone page (MOB-06)', () => {
  it('calls core with no session for a token of its shape, and not at all for another', async () => {
    expect(await openCapture('../files/x')).toBe(null)
    expect(await openCapture(`${TOKEN}c`)).toBe(null)
    expect(calls).toEqual([])
    await prepareCapturePhoto(TOKEN, { mimeType: 'image/jpeg', sizeBytes: 3 })
    expect(calls[0]?.path).toBe(`capture/${TOKEN}/uploads`)
    expect(calls[0]?.options).toMatchObject({
      token: null,
      ip: '203.0.113.9',
      userAgent: 'Phone',
      method: 'POST',
      body: { mimeType: 'image/jpeg', sizeBytes: 3 },
    })
  })

  it('answers the kind asked, null for a link gone, and fails on a fault of core', async () => {
    body = JSON.stringify({ category: 'identity_document', step: null, photos: 0 })
    expect((await openCapture(TOKEN))?.category).toBe('identity_document')
    expect(calls[0]?.options.method).toBeUndefined()
    status = 404
    expect(await openCapture(TOKEN)).toBe(null)
    status = 503
    await expect(openCapture(TOKEN)).rejects.toThrow('503')
    status = 200
    body = 'not json'
    expect((await finishCapture(TOKEN)).body).toEqual({})
  })
})

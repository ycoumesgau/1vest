// MOB-06's phone page holds the capture link's token in its address: no Referer, no index.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/capture', () => ({ CAPTURE_TOKEN: /^$/, openCapture: async () => null }))
vi.mock('./actions', () => ({}))
const { metadata } = await import('./page')

describe('the phone page of a capture link', () => {
  it('sends no Referer, which would carry the token, and is kept by no robot', () => {
    expect(metadata.referrer).toBe('no-referrer')
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})

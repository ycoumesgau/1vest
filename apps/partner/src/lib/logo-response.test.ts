import { describe, expect, it } from 'vitest'
import { logoResponse } from './logo-response'

describe('PAR-61: the logo the partner portal passes on', () => {
  it('runs nothing and is taken for nothing but its type', () => {
    const r = logoResponse(new ArrayBuffer(4), 'image/svg+xml')
    expect(r.headers.get('content-type')).toBe('image/svg+xml')
    expect(r.headers.get('content-security-policy')).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    )
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(logoResponse(new ArrayBuffer(1), null).headers.get('content-type')).toBe(
      'application/octet-stream',
    )
  })
})

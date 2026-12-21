import { describe, expect, it } from 'vitest'
import { logoResponse } from './logo-response'

describe('PAR-61: a firm’s logo as served', () => {
  it('runs nothing and is taken for nothing but its type', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
    const r = logoResponse({ bytes: svg, type: 'image/svg+xml', hash: 'abc' })
    expect(r.headers.get('content-type')).toBe('image/svg+xml')
    expect(r.headers.get('content-security-policy')).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    )
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('etag')).toBe('"abc"')
    expect(Buffer.from(await r.arrayBuffer()).equals(svg)).toBe(true)
  })
})

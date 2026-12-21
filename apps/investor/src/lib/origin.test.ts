// The page a document was opened from (`?depuis=`, owner's test of 16/12/2026): kept only as a
// path of this portal, never another host.

import { describe, expect, it, vi } from 'vitest'

vi.mock('./core', () => ({ api: {} }))
const { originOf } = await import('./documents')

describe('originOf', () => {
  it('keeps a path of this portal', () => {
    expect(originOf('/portefeuille/p1')).toBe('/portefeuille/p1')
    expect(originOf('/documents?onglet=fonds')).toBe('/documents?onglet=fonds')
  })
  it('refuses another host, a scheme, a dotted way out, or nothing', () => {
    for (const from of ['//evil.com', '/\\evil.com', 'https://x', '/.//evil.com', '/..//x', ''])
      expect(originOf(from)).toBe(null)
    expect(originOf(undefined)).toBe(null)
  })
})

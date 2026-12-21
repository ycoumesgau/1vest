import { describe, expect, it } from 'vitest'
import { ribFileName } from './payment-files'

describe('the RIB’s file name in the portal’s header (#1264)', () => {
  const id = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
  it('passes on a plain name', () => {
    expect(ribFileName('onevest-rib-souscription-SOUS-2026-0042.pdf', id)).toBe(
      'onevest-rib-souscription-SOUS-2026-0042.pdf',
    )
  })
  it('makes one from the order for a name with a quote, a break or nothing', () => {
    for (const given of ['a"b.pdf', 'a\r\nb.pdf', 'a;b.pdf', '', null]) {
      expect(ribFileName(given, id)).toBe('rib-0f1e2d3c.pdf')
    }
  })
})

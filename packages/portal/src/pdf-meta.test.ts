import { describe, expect, it } from 'vitest'
import { sizedMeta } from './pdf'

describe('the line under a document’s title while nothing is drawn (D0 v115)', () => {
  it('says the size in place of the page count, once known', () => {
    expect(sizedMeta('1vest Capital Europe 3 · PDF · 48 pages', 1_800_000, 'fr')).toBe(
      '1vest Capital Europe 3 · PDF · 1,8 Mo',
    )
    expect(sizedMeta('PDF · 1 page', 13_900_000, 'en')).toBe('PDF · 13.9 MB')
    // A line without a count gets the size at its end; an unknown size leaves it as it is.
    expect(sizedMeta('Version de février 2026 · PDF', 400_000, 'fr')).toBe(
      'Version de février 2026 · PDF · 0,4 Mo',
    )
    expect(sizedMeta('PDF · 3 pages', null, 'fr')).toBe('PDF · 3 pages')
  })
})

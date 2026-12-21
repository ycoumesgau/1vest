import { describe, expect, it } from 'vitest'
import { monthOf } from './checks'

/** BO-21, line 4: the regulation's edition as D3 writes it, the month in Paris. */
describe('the month of an edition', () => {
  it('is the month in Paris, across a month boundary in UTC', () => {
    expect(monthOf(new Date('2026-10-31T23:30:00.000Z'))).toBe('2026-11')
    expect(monthOf(new Date('2026-10-20T10:00:00.000Z'))).toBe('2026-10')
  })
})

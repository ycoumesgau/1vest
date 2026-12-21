// The debit day the mandate's sheet shows before the signature, as `core` plans it.
import { describe, expect, it } from 'vitest'
import { plannedDebitDay } from './debit-day'

describe('plannedDebitDay', () => {
  it('counts two business days from today in Paris', () => {
    // Friday 27/11/2026, 14:32 in Paris: Monday then Tuesday.
    expect(plannedDebitDay(new Date('2026-11-27T13:32:00Z'))).toBe('2026-12-01')
    // Monday: Wednesday.
    expect(plannedDebitDay(new Date('2026-11-30T09:00:00Z'))).toBe('2026-12-02')
    // Saturday: Tuesday.
    expect(plannedDebitDay(new Date('2026-11-28T09:00:00Z'))).toBe('2026-12-01')
  })

  it('takes the day in Paris, not in UTC', () => {
    // 23:30 UTC on Thursday is Friday 00:30 in Paris: Monday then Tuesday.
    expect(plannedDebitDay(new Date('2026-11-26T23:30:00Z'))).toBe('2026-12-01')
  })
})

import { describe, expect, it } from 'vitest'
import { closingDay, daysCovered } from './attributions'

/** BO-85's arithmetic of days (#575): a quarter shared, and where « Sans cabinet » closes. */
describe('the days of an attribution', () => {
  it('counts each day of a quarter once, whatever the stretches of one firm overlap', () => {
    const q = ['2026-07-01', '2026-09-30'] as const
    expect(daysCovered([{ startsOn: '2026-07-01', endsOn: '2026-08-15' }], ...q)).toBe(46)
    // Two subscriptions of one firm, both open: the quarter once, not twice.
    expect(
      daysCovered(
        [
          { startsOn: '2025-01-10', endsOn: null },
          { startsOn: '2026-08-01', endsOn: null },
        ],
        ...q,
      ),
    ).toBe(92)
    // Overlapping, then a gap, then another stretch.
    expect(
      daysCovered(
        [
          { startsOn: '2026-07-01', endsOn: '2026-07-10' },
          { startsOn: '2026-07-05', endsOn: '2026-07-20' },
          { startsOn: '2026-09-01', endsOn: null },
        ],
        ...q,
      ),
    ).toBe(20 + 30)
    expect(daysCovered([{ startsOn: '2026-10-01', endsOn: null }], ...q)).toBe(0)
    // Two stretches sharing their day: that day once.
    expect(
      daysCovered(
        [
          { startsOn: '2026-07-01', endsOn: '2026-07-10' },
          { startsOn: '2026-07-10', endsOn: '2026-07-20' },
        ],
        ...q,
      ),
    ).toBe(20)
  })

  it('closes « Sans cabinet » on the later of the agreement’s end, the last quarter issued and the row’s start', () => {
    // The agreement ended before the last quarter issued: the quarter's end, never inside it.
    expect(closingDay('2026-05-31', '2026-06-30', '2025-01-10')).toBe('2026-06-30')
    expect(closingDay('2026-08-15', '2026-06-30', '2025-01-10')).toBe('2026-08-15')
    expect(closingDay('2026-06-30', '2026-06-30', '2026-07-06')).toBe('2026-07-06')
    expect(closingDay(null, null, '2026-07-06')).toBe('2026-07-06')
  })
})

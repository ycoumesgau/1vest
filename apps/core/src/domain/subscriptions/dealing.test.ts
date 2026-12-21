import { describe, expect, it } from 'vitest'
import { dealingRule, nextDealing } from './dealing'

/** VCE 3's rule (regulation, 9.1): received by Thursday at noon, Paris time. */
const VCE3 = { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' }

describe('the next dealing of a fund’s rule (INV-52, `order.cut_off`)', () => {
  it('is the coming Thursday at noon, Paris time, in winter and in summer', () => {
    // Sunday 29 November 2026, winter time (UTC+1).
    expect(nextDealing(VCE3, new Date('2026-11-29T21:00:00Z'))).toEqual({
      cutOff: '2026-12-03T11:00:00.000Z',
      dealingDate: '2026-12-03',
      rule: VCE3,
    })
    // Monday 15 June 2026, summer time (UTC+2).
    expect(nextDealing(VCE3, new Date('2026-06-15T08:00:00Z')).cutOff).toBe(
      '2026-06-18T10:00:00.000Z',
    )
  })

  it('takes an order received at noon itself that week, and one a second later the next', () => {
    expect(nextDealing(VCE3, new Date('2026-12-03T10:59:00Z')).dealingDate).toBe('2026-12-03')
    expect(nextDealing(VCE3, new Date('2026-12-03T11:00:00Z')).dealingDate).toBe('2026-12-03')
    expect(nextDealing(VCE3, new Date('2026-12-03T11:00:01Z')).dealingDate).toBe('2026-12-10')
  })

  it('reads the Paris day, not the UTC one, across midnight and a change of offset', () => {
    // Wednesday 23:30 UTC is Thursday 00:30 in Paris: that same Thursday.
    expect(nextDealing(VCE3, new Date('2026-12-02T23:30:00Z')).dealingDate).toBe('2026-12-03')
    // The week of the change to summer time (Sunday 29 March 2026).
    expect(nextDealing(VCE3, new Date('2026-03-28T12:00:00Z')).cutOff).toBe(
      '2026-04-02T10:00:00.000Z',
    )
  })

  it('reads a rule only when the calendar gives a whole one', () => {
    expect(dealingRule({ dealingCalendar: { rule: VCE3 } })).toEqual(VCE3)
    for (const rule of [
      undefined,
      { ...VCE3, weekday: 0 },
      { ...VCE3, weekday: 8 },
      { ...VCE3, time: '24:00' },
      { ...VCE3, time: '12h' },
      { weekday: 4, time: '12:00' },
    ]) {
      expect(dealingRule({ dealingCalendar: { rule } }), JSON.stringify(rule)).toBeNull()
    }
    expect(dealingRule({ dealingCalendar: null })).toBeNull()
  })
})

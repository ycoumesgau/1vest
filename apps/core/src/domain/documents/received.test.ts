import { describe, expect, it } from 'vitest'
import { arrivalOfDay, receivedOn } from './received'

describe('the day a piece arrived', () => {
  const now = new Date('2026-11-30T23:30:00.000Z') // 1 December, 00:30 in Paris
  it('is a real day, up to today in Paris', () => {
    expect(receivedOn('2026-12-01', now)).toBe('2026-12-01')
    expect(receivedOn('2026-11-27', now)).toBe('2026-11-27')
    expect(receivedOn('2026-12-02', now)).toBe('future')
    expect(receivedOn(undefined, now)).toBe(null)
  })
  it('refuses anything else', () => {
    for (const v of ['2026-02-31', '1', '0', 'Nov 27 2026', '2026-11-27T10:00:00Z', 'hier'])
      expect(receivedOn(v, now), v).toBe('invalid')
  })
})

describe('the instant a paper form arrived, from its day (#243)', () => {
  const opened = new Date('2026-11-30T14:00:00.000Z')
  const now = new Date('2026-12-02T09:00:00.000Z')
  it('is midday, kept between the opening of the order and now', () => {
    expect(arrivalOfDay('2026-12-01', opened, now)).toEqual(new Date('2026-12-01T12:00:00.000Z'))
    // The day the order was opened, after midday: its opening.
    expect(arrivalOfDay('2026-11-30', opened, now)).toEqual(opened)
    // Today, before midday: now.
    expect(arrivalOfDay('2026-12-02', opened, now)).toEqual(now)
  })
  it('is none before the order or after today', () => {
    expect(arrivalOfDay('2026-11-29', opened, now)).toBeNull()
    expect(arrivalOfDay('2026-12-03', opened, now)).toBeNull()
    expect(arrivalOfDay('2026-02-30', opened, now)).toBeNull()
  })
})

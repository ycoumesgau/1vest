import { describe, expect, it } from 'vitest'
import { closingOfInput, singular } from './votes'

describe('singular', () => {
  it('reads 0 as a singular in French (« 0 entité a voté »), a plural in English', () => {
    expect(singular(0, 'fr')).toBe(true)
    expect(singular(1, 'fr')).toBe(true)
    expect(singular(2, 'fr')).toBe(false)
    expect(singular(0, 'en')).toBe(false)
    expect(singular(1, 'en')).toBe(true)
  })
})

describe('closingOfInput', () => {
  it('reads « JJ/MM/AAAA, HH:MM » in Paris, winter and summer', () => {
    expect(closingOfInput('20/01/2027, 18:00')).toBe('2027-01-20T17:00:00.000Z')
    expect(closingOfInput('18/06/2027 18h00')).toBe('2027-06-18T16:00:00.000Z')
  })
  it('reads the days the clocks change at the instant, not at noon', () => {
    // 28 March 2027: 01:30 is still winter time (UTC+1); 31 October 2027: 00:30 is still summer.
    expect(closingOfInput('28/03/2027, 01:30')).toBe('2027-03-28T00:30:00.000Z')
    expect(closingOfInput('28/03/2027, 18:00')).toBe('2027-03-28T16:00:00.000Z')
    expect(closingOfInput('31/10/2027, 00:30')).toBe('2027-10-30T22:30:00.000Z')
    expect(closingOfInput('31/10/2027, 18:00')).toBe('2027-10-31T17:00:00.000Z')
  })
  it('refuses a day off the calendar or an hour past 23', () => {
    expect(closingOfInput('31/02/2027, 18:00')).toBeNull()
    expect(closingOfInput('20/01/2027, 24:00')).toBeNull()
    expect(closingOfInput('20/01/2027')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { unitsWithoutNav } from './journey'

describe('unitsWithoutNav (#656, D2 v170 `PAR-31-minimum`, state 3 g)', () => {
  it('is the minimum in units of a class with no NAV, null otherwise', () => {
    expect(unitsWithoutNav({ minimumUnits: 10, nav: null })).toBe(10)
    expect(unitsWithoutNav({ minimumUnits: 10 })).toBe(10)
    expect(unitsWithoutNav({ minimumUnits: 10, nav: { value: '150.000000' } })).toBe(null)
    expect(unitsWithoutNav({ minimumUnits: null, nav: null })).toBe(null)
    expect(unitsWithoutNav(undefined)).toBe(null)
  })
})

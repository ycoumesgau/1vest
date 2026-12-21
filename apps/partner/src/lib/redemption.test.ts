// PAR-21 (#439, step 2): the unit value written as `core` and the other portals round it.

import { describe, expect, it } from 'vitest'
import { navText, unitsText } from './redemption'

describe('navText', () => {
  it('writes a NAV to the cent, half up as core, never by a float', () => {
    // 158,515 € is 158,51 € by a float's 158.51499…; core and the back office read 158,52 €.
    expect(navText('158.515000', 'fr').replace(/\s/g, ' ')).toBe('158,52 €')
    expect(navText('1.005000', 'fr').replace(/\s/g, ' ')).toBe('1,01 €')
    expect(navText('158.510000', 'en')).toBe('€158.51')
  })
})

describe('unitsText', () => {
  it('drops a trailing zero, keeps the fraction the class allows', () => {
    expect(unitsText(50_470, 3, 'fr')).toBe('50,47')
    expect(unitsText(331_000, 3, 'fr')).toBe('331')
  })
})

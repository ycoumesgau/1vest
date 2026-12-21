import { COUNTRIES, countryOf } from '@1vest/places'
import { describe, expect, it } from 'vitest'
import { dayOf, inCountry, textOfDay } from './country-in'

const fr = (iso2: string) => inCountry(iso2, countryOf(iso2)?.name ?? '', 'fr')

describe('inCountry (D1 INV-44 « Votre numéro fiscal en France »)', () => {
  it('reads gender, number and article in French', () => {
    expect(
      ['FR', 'BE', 'PT', 'US', 'MT', 'IR', 'MX', 'BB', 'CK', 'KR', 'HT', 'NL', 'LU', 'EC'].map(fr),
    ).toEqual([
      'en France',
      'en Belgique',
      'au Portugal',
      'aux États-Unis',
      'à Malte',
      'en Iran',
      'au Mexique',
      'à la Barbade',
      'aux îles Cook',
      'en Corée du Sud',
      'en Haïti',
      'aux Pays-Bas',
      'au Luxembourg',
      'en Équateur',
    ])
  })

  it('names no code outside Insee’s list in its exceptions', () => {
    const known = new Set(COUNTRIES.map((c) => c.iso2))
    for (const iso2 of ['GI', 'SH', 'BQ', 'SX', 'TW', 'BH', 'WS', 'PW', 'AX', 'PN', 'GW', 'BZ'])
      expect(known.has(iso2)).toBe(true)
  })

  it('puts « the » before a plural or a union in English', () => {
    expect(inCountry('US', 'United States', 'en')).toBe('in the United States')
    expect(inCountry('NL', 'Netherlands', 'en')).toBe('in the Netherlands')
    expect(inCountry('CK', 'Cook Islands', 'en')).toBe('in the Cook Islands')
    expect(inCountry('BE', 'Belgium', 'en')).toBe('in Belgium')
  })
})

describe('dayOf, textOfDay (« JJ/MM/AAAA »)', () => {
  it('keeps a real day only', () => {
    expect(dayOf('01/09/2021')).toBe('2021-09-01')
    expect(dayOf('1/9/2021')).toBe('2021-09-01')
    expect(dayOf('31/02/2021')).toBeNull()
    expect(dayOf('2021-09-01')).toBeNull()
    expect(dayOf('01/09/21')).toBeNull()
    expect(textOfDay('2021-09-01')).toBe('01/09/2021')
    expect(textOfDay(undefined)).toBe('')
  })
})

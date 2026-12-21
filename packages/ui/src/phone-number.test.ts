import { describe, expect, it } from 'vitest'
import {
  countryOfCode,
  countryOfNumber,
  ofCountry,
  PHONE_COMMON,
  phoneCountries,
  phoneCountry,
  phoneExample,
  phoneMessage,
  phoneNumberOf,
  phoneProblem,
  phoneValueOf,
  readInternational,
  searchPhoneCountries,
} from './phone-number'

const FR = { country: 'FR', text: '' }
const french = (text: string) => ({ ...FR, text })

describe('the countries', () => {
  it('lists each country and territory with a code of its own, in the interface language', () => {
    const fr = phoneCountries('fr')
    const names = (iso: string, list = fr) => list.find((c) => c.iso === iso)
    expect(names('RE')).toMatchObject({ name: 'La Réunion', dial: '+262' })
    expect(names('GP')).toMatchObject({ name: 'Guadeloupe', dial: '+590' })
    expect(names('MQ')).toMatchObject({ name: 'Martinique', dial: '+596' })
    expect(names('GB')).toMatchObject({ name: 'Royaume-Uni', dial: '+44' })
    expect(names('GB', phoneCountries('en'))?.name).toBe('United Kingdom')
    // alphabetical order of the language, accents aside: « Albanie » comes before « Allemagne »
    const order = fr.map((c) => c.name)
    expect(order.indexOf('Albanie') < order.indexOf('Allemagne')).toBe(true)
    expect(new Set(fr.map((c) => c.iso)).size).toBe(fr.length)
    expect(fr.length > 230).toBe(true)
  })

  it('has every « most used » country in the list', () => {
    const all = phoneCountries('fr').map((c) => c.iso)
    expect(PHONE_COMMON.every((iso) => all.includes(iso))).toBe(true)
  })

  it('falls back on France for an unknown code', () => {
    expect(phoneCountry('ZZ', 'fr').iso).toBe('FR')
  })
})

describe('what a number with its country code says', () => {
  it('reads « + » and « 00 », and keeps the rest as written', () => {
    expect(readInternational('+32 475 12 34 56')).toEqual({ code: '32', rest: '475 12 34 56' })
    expect(readInternational('0032 475 12 34 56')).toEqual({ code: '32', rest: '475 12 34 56' })
    expect(readInternational('+33 (0)6 12 34 56 78')).toEqual({ code: '33', rest: '6 12 34 56 78' })
    expect(readInternational('+33(0)6.12.34.56.78')).toEqual({ code: '33', rest: '6.12.34.56.78' })
    expect(readInternational('+352 628 123 456')).toEqual({ code: '352', rest: '628 123 456' })
  })

  it('does not read a national number, nor a code not yet typed', () => {
    expect(readInternational('06 12 34 56 78')).toBeNull()
    expect(readInternational('+')).toBeNull()
    expect(readInternational('00')).toBeNull()
    expect(readInternational('')).toBeNull()
  })

  it('tells the country of a code that has one, or of the number when it has several', () => {
    expect(countryOfNumber('32', '475 12 34 56')).toBe('BE')
    expect(countryOfNumber('1', '604 555 0100')).toBe('CA')
    expect(countryOfNumber('1', '202 555 0100')).toBe('US')
    expect(countryOfNumber('262', '692 12 34 56')).toBe('RE')
    // a code of several countries and a number too short to tell: not guessed
    expect(countryOfNumber('1', '20')).toBeNull()
  })

  it('keeps the chosen country when it has the code, else the first of the language', () => {
    expect(countryOfCode('1', 'CA', 'fr')).toBe('CA')
    expect(countryOfCode('1', 'FR', 'fr')).toBe(
      phoneCountries('fr').find((c) => c.dial === '+1')?.iso,
    )
    expect(countryOfCode('33', 'BE', 'fr')).toBe('FR')
  })

  it('makes a value of a number: its own country and its national part', () => {
    expect(phoneValueOf('+32 475 12 34 56')).toEqual({ country: 'BE', text: '475 12 34 56' })
    expect(phoneValueOf('+33627500970')).toEqual({ country: 'FR', text: '6 27 50 09 70' })
    expect(phoneValueOf('06 27 50 09 70')).toEqual({ country: 'FR', text: '06 27 50 09 70' })
    expect(phoneValueOf('0475 12 34 56', 'BE')).toEqual({ country: 'BE', text: '0475 12 34 56' })
    // the chosen country stays when the code is its own
    expect(phoneValueOf('+1', 'CA')).toEqual({ country: 'CA', text: '' })
  })
})

describe('the number for core', () => {
  it('gives + and the digits, without the national 0 (« 06… » in France is +336…)', () => {
    expect(phoneNumberOf(french('06 27 50 09 70'))).toBe('+33627500970')
    expect(phoneNumberOf(french('6 27 50 09 70'))).toBe('+33627500970')
    expect(phoneNumberOf(french('06.27.50.09.70'))).toBe('+33627500970')
    expect(phoneNumberOf(french('(06) 27-50-09-70'))).toBe('+33627500970')
    expect(phoneNumberOf({ country: 'BE', text: '0475 12 34 56' })).toBe('+32475123456')
    expect(phoneNumberOf({ country: 'CH', text: '078 123 45 67' })).toBe('+41781234567')
    expect(phoneNumberOf({ country: 'GB', text: '07400 123456' })).toBe('+447400123456')
  })

  it('gives nothing for an empty field, and what was typed for a number too short to be read', () => {
    expect(phoneNumberOf(french('  '))).toBe('')
    expect(phoneNumberOf(french('abc'))).toBe('')
    expect(phoneNumberOf(french('06 27 5'))).toBe('+336275')
    // still a plus and digits, so core's rule can read it
    expect(/^\+\d{6,15}$/.test(phoneNumberOf(french('06 27 50 09 7')))).toBe(true)
  })

  it('takes an international number typed whole, whatever the country chosen', () => {
    expect(phoneNumberOf(french('+32 475 12 34 56'))).toBe('+32475123456')
    expect(phoneNumberOf(french('0032 475 12 34 56'))).toBe('+32475123456')
    expect(phoneNumberOf(french('+33 (0)6 12 34 56 78'))).toBe('+33612345678')
  })
})

describe('the check', () => {
  it('accepts a mobile of the chosen country, written any way', () => {
    for (const text of ['06 27 50 09 70', '6 27 50 09 70', '06.27.50.09.70', '+33 6 27 50 09 70'])
      expect(phoneProblem(french(text)), text).toBeNull()
    expect(phoneProblem({ country: 'BE', text: '0475 12 34 56' })).toBeNull()
    expect(phoneProblem({ country: 'CH', text: '078 123 45 67' })).toBeNull()
    expect(phoneProblem({ country: 'RE', text: '0692 12 34 56' })).toBeNull()
  })

  it('refuses a number that is not a mobile of the country', () => {
    expect(phoneProblem(french('06 27 50 09'))).toBe('invalid') // too short
    expect(phoneProblem(french('01 23 45 67 89'))).toBe('invalid') // a landline
    expect(phoneProblem(french('0692 12 34 56'))).toBe('invalid') // La Réunion is not France
    expect(phoneProblem({ country: 'BE', text: '06 27 50 09 70' })).toBe('invalid')
    expect(phoneProblem(french('+32 475 12 34 56'))).toBe('invalid') // BE's number under France
  })

  it('lets the demo’s invented mobiles through (06 39 98 xx xx), and no other 0639', () => {
    for (const text of ['06 39 98 00 01', '+33 6 39 98 00 90', '0033 6 39 98 41 07'])
      expect(phoneProblem(french(text)), text).toBeNull()
    expect(phoneNumberOf(french('06 39 98 00 01'))).toBe('+33639980001')
    // Mayotte's own mobiles, and the same digits under another country, stay refused.
    expect(phoneProblem(french('0639 12 34 56'))).toBe('invalid')
    expect(phoneProblem({ country: 'BE', text: '06 39 98 00 01' })).toBe('invalid')
  })

  it('asks for a number only when it is required', () => {
    expect(phoneProblem(french(''))).toBe('empty')
    expect(phoneProblem(french(''), false)).toBeNull()
    expect(phoneProblem(french(' - '), false)).toBeNull()
  })
})

describe('the messages', () => {
  it('gives the example of the chosen country, written as it is there', () => {
    expect(phoneExample('FR')).toBe('06 12 34 56 78')
    expect(phoneExample('CH')).toBe('078 123 45 67')
    expect(phoneMessage('invalid', 'FR', 'fr')).toBe(
      'Ce numéro ne correspond pas à un mobile de France (+33). Exemple : 06 12 34 56 78.',
    )
    expect(phoneMessage('invalid', 'CH', 'fr')).toBe(
      'Ce numéro ne correspond pas à un mobile de Suisse (+41). Exemple : 078 123 45 67.',
    )
    expect(phoneMessage('invalid', 'FR', 'en')).toBe(
      'This is not a mobile number for France (+33). Example: 06 12 34 56 78.',
    )
    expect(phoneMessage('empty', 'FR', 'fr')).toBe('Saisissez votre numéro de mobile.')
    expect(phoneMessage('empty', 'FR', 'en')).toBe('Enter your mobile number.')
  })

  it('writes « de », « du », « des », « d’ » after the country as French does', () => {
    const of = (iso: string) => ofCountry(phoneCountry(iso, 'fr'), 'fr')
    expect(of('FR')).toBe('de France')
    expect(of('BE')).toBe('de Belgique')
    expect(of('LU')).toBe('du Luxembourg')
    expect(of('PT')).toBe('du Portugal')
    expect(of('NL')).toBe('des Pays-Bas')
    expect(of('US')).toBe('des États-Unis')
    expect(of('IT')).toBe('d’Italie')
    expect(of('DE')).toBe('d’Allemagne')
    expect(of('RE')).toBe('de La Réunion')
    expect(ofCountry(phoneCountry('NL', 'en'), 'en')).toBe('for the Netherlands')
  })
})

describe('the search', () => {
  const countries = phoneCountries('fr')
  const names = (text: string) => searchPhoneCountries(countries, text)?.map((m) => m.country.iso)

  it('is empty for an empty text: the list is the whole list', () => {
    expect(searchPhoneCountries(countries, '  ')).toBeNull()
  })

  it('finds by the start of a name or of a word, accents and capitals aside', () => {
    expect(names('Bel')).toEqual(['BE', 'BZ'])
    expect(names('reu')).toEqual(['RE'])
    expect(names('REUNION')).toEqual(['RE'])
    expect(names('zz')).toEqual([])
    const bel = searchPhoneCountries(countries, 'Bel')?.[0]
    expect(bel?.name).toBe(0)
  })

  it('finds by the code, with « + », « 00 » or the digits alone', () => {
    expect(names('+32')).toEqual(['BE'])
    expect(names('32')).toEqual(['BE'])
    expect(names('0032')).toEqual(['BE'])
    expect(names('+41')).toEqual(['CH'])
    expect(searchPhoneCountries(countries, '+32')?.[0]?.dial).toBe(3)
    expect(names('+26')?.includes('RE')).toBe(true)
  })
})

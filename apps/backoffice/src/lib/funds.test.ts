import { describe, expect, it } from 'vitest'
import {
  clockOf,
  eurosField,
  insurersOnly,
  isinValid,
  knownOf,
  neverOffered,
  opens,
  percentField,
  rate,
  typedBp,
  typedCents,
  typedDay,
  typedDecimal,
  typedNumber,
  typedRule,
  typedUnits,
  typedWhole,
  weekdayName,
} from './funds'

// BO-61 and BO-62 (#572): what a field shows of `core`'s values, and what it sends back.
describe('the fields of a fund', () => {
  it('shows cents and basis points as French or English numbers', () => {
    expect(eurosField(2_000_000, 'fr')).toBe('20\u202f000,00')
    expect(eurosField(2_000_000, 'en')).toBe('20,000.00')
    expect(eurosField(null, 'fr')).toBe('')
    expect(percentField(400, 'fr')).toBe('4,00')
    expect(percentField(null, 'en')).toBe('')
    expect(rate(5000, 'fr')).toBe('50')
    expect(rate(3570, 'fr')).toBe('35,70')
  })

  it('reads a number typed either way, the last separator being the decimal one', () => {
    expect(typedNumber('20 000,00')).toBe(20000)
    expect(typedNumber('20,000.00')).toBe(20000)
    expect(typedNumber('4,5 %')).toBe(4.5)
    expect(typedNumber('1.234,56 €')).toBe(1234.56)
    expect(typedNumber('')).toBeNull()
    expect(typedNumber('quatre')).toBeNull()
    expect(typedNumber('-4')).toBeNull()
    // One separator before three digits: a group in the caller's language, else the decimals.
    expect(typedNumber('25,000', 'en')).toBe(25000)
    expect(typedNumber('25,000', 'fr')).toBe(25)
    expect(typedNumber('1.000', 'fr')).toBe(1000)
    expect(typedNumber('1.000', 'en')).toBe(1)
    expect(typedNumber('1,000,000', 'fr')).toBe(1_000_000)
    expect(typedNumber('4.5', 'fr')).toBe(4.5)
    expect(typedNumber('4,5', 'en')).toBe(4.5)
    expect(typedNumber('1,23,456.00', 'en')).toBeNull()
    expect(typedNumber('1.2.3', 'fr')).toBeNull()
  })

  it('gives cents and basis points: null when empty, NaN when not a number', () => {
    expect(typedCents('20 000,00')).toBe(2_000_000)
    expect(typedCents('0,1')).toBe(10)
    // What a field shows is read back as it was, its narrow spaces too.
    expect(typedCents(eurosField(2_000_000, 'fr'))).toBe(2_000_000)
    expect(typedBp(percentField(3570, 'en'))).toBe(3570)
    expect(typedCents('  ')).toBeNull()
    expect(Number.isNaN(typedCents('vingt'))).toBe(true)
    expect(typedBp('4,00')).toBe(400)
    expect(typedBp('35,7')).toBe(3570)
    expect(Number.isNaN(typedBp('0,125'))).toBe(true)
    expect(Number.isNaN(typedCents('20 000,005'))).toBe(true)
    expect(typedCents('20 000,50')).toBe(2_000_050)
    expect(typedBp('')).toBeNull()
    expect(Number.isNaN(typedBp('4 pour cent'))).toBe(true)
  })

  it('gives core an exact decimal for a NAV, six decimals at most', () => {
    expect(typedDecimal('158,51')).toBe('158.51')
    expect(typedDecimal('158.510001 €')).toBe('158.510001')
    expect(typedDecimal('0158')).toBe('158')
    expect(typedDecimal('158,5100011')).toBeNull()
    expect(typedDecimal('-1')).toBeNull()
    expect(typedDecimal('')).toBeNull()
  })

  it("reads a NAV in the caller's language: a comma groups thousands in English", () => {
    expect(typedDecimal('1,058.51', 'en')).toBe('1058.51')
    expect(typedDecimal('1 058,51', 'fr')).toBe('1058.51')
    expect(typedDecimal('1,058', 'en')).toBe('1058')
    expect(typedDecimal('1,058', 'fr')).toBe('1.058')
    expect(typedDecimal('158.51', 'en')).toBe('158.51')
  })

  it('reads a whole number in a sentence, none in « Aucune »', () => {
    expect(typedWhole('5 ans', 'years')).toBe(5)
    expect(typedWhole('1 year', 'years')).toBe(1)
    expect(typedWhole('10', 'days')).toBe(10)
    expect(typedWhole('14 jours', 'days')).toBe(14)
    expect(typedWhole('Aucune', 'years')).toBeNull()
    expect(typedWhole('', 'days')).toBeNull()
    // Another unit, a fraction or words are not read as the field's number.
    expect(Number.isNaN(typedWhole('18 mois', 'years'))).toBe(true)
    expect(Number.isNaN(typedWhole('2 semaines', 'days'))).toBe(true)
    expect(Number.isNaN(typedWhole('5 jours', 'years'))).toBe(true)
    expect(Number.isNaN(typedWhole('1,5', 'days'))).toBe(true)
    expect(Number.isNaN(typedWhole('dix ans', 'years'))).toBe(true)
  })

  it('reads a day typed JJ/MM/AAAA or ISO, and refuses a day the calendar has not', () => {
    expect(typedDay('13/11/2026')).toBe('2026-11-13')
    expect(typedDay('3/1/2026')).toBe('2026-01-03')
    expect(typedDay('2026-11-13')).toBe('2026-11-13')
    expect(typedDay('30/02/2026')).toBeNull()
    expect(typedDay('2026-13-01')).toBeNull()
    expect(typedDay('demain')).toBeNull()
  })
})

describe('the weekly rule of « Calendrier de centralisation »', () => {
  it('reads the weekday and the time of a French or English sentence, in Paris', () => {
    const paris = { timeZone: 'Europe/Paris' }
    expect(typedRule('Chaque jeudi à 12 h, heure de Paris')).toEqual({
      weekday: 4,
      time: '12:00',
      ...paris,
    })
    expect(typedRule('Chaque mercredi à 9 h 30')).toEqual({ weekday: 3, time: '09:30', ...paris })
    expect(typedRule('Every Thursday at 12:30')).toEqual({ weekday: 4, time: '12:30', ...paris })
    expect(typedRule('Chaque vendredi à 17h')).toEqual({ weekday: 5, time: '17:00', ...paris })
  })

  it('refuses a sentence without a weekday or a time, or a time no clock shows', () => {
    expect(typedRule('Chaque jeudi')).toBeNull()
    expect(typedRule('À 12 h')).toBeNull()
    expect(typedRule('Chaque jeudi à 25 h')).toBeNull()
    expect(typedRule('Chaque jeudi à 12 h 75')).toBeNull()
    // Never a time twelve hours off, nor a minute dropped.
    expect(typedRule('Every Thursday at 2:30 pm')).toBeNull()
    expect(typedRule('Every Thursday at 2 PM')).toBeNull()
    expect(typedRule('Chaque jeudi à 9 h 5')).toBeNull()
  })

  it('writes the rule back as the field shows it', () => {
    expect(weekdayName(4, 'fr')).toBe('jeudi')
    expect(weekdayName(4, 'en')).toBe('Thursday')
    expect(clockOf('12:00', 'fr')).toBe('12 h')
    expect(clockOf('12:30', 'fr')).toBe('12 h 30')
    expect(clockOf('12:00', 'en')).toBe('12:00')
    // What the page writes, read again, is the same rule.
    const sentence = `Chaque ${weekdayName(4, 'fr')} à ${clockOf('12:30', 'fr')}, heure de Paris`
    expect(typedRule(sentence)).toEqual({ weekday: 4, time: '12:30', timeZone: 'Europe/Paris' })
  })
})

describe('« Qui peut souscrire »', () => {
  it('keeps only the kinds and routes it knows, in their order (#616)', () => {
    const kinds = ['natural_person', 'legal_person', 'insurer'] as const
    expect(knownOf(['insurer', 'retail', 'natural_person'], kinds)).toEqual([
      'natural_person',
      'insurer',
    ])
    expect(knownOf([], kinds)).toEqual([])
  })

  it('says « Jamais proposée » of a class only the team or banks subscribe (D3 v163)', () => {
    expect(neverOffered(['management_team'])).toBe(true)
    expect(neverOffered(['financial_institution', 'management_team'])).toBe(true)
    // VCE 3's D: banks, and persons beside them, who subscribe here.
    expect(neverOffered(['financial_institution', 'natural_person', 'legal_person'])).toBe(false)
    expect(neverOffered([])).toBe(false)
    expect(insurersOnly(['insurer'])).toBe(true)
    expect(insurersOnly(['insurer', 'legal_person'])).toBe(false)
    expect(insurersOnly([])).toBe(false)
  })

  it('reads a number of units, with or without its word', () => {
    expect(typedUnits('1 000')).toBe(1000)
    expect(typedUnits('10 parts')).toBe(10)
    expect(typedUnits('1 part')).toBe(1)
    expect(typedUnits('5 units')).toBe(5)
    expect(typedUnits('')).toBeNull()
    expect(Number.isNaN(typedUnits('1,5'))).toBe(true)
    // `core` keeps units in an `integer` column.
    expect(typedUnits('2 147 483 647')).toBe(2_147_483_647)
    expect(Number.isNaN(typedUnits('2 147 483 648'))).toBe(true)
    expect(Number.isNaN(typedUnits('dix'))).toBe(true)
  })
})

describe('isinValid', () => {
  it('holds a published ISIN and refuses a wrong check digit or format', () => {
    expect(isinValid('FR1V63091634')).toBe(true)
    expect(isinValid('US0378331005')).toBe(true)
    expect(isinValid('FR0013301547')).toBe(false)
    expect(isinValid('FR001330154')).toBe(false)
    expect(isinValid('fr1v63091634')).toBe(false)
  })
})

describe('opens', () => {
  const office = (fund: boolean, nav: boolean) => ({
    fundId: 'f',
    taxOption: null,
    declarationCount: 0,
    retroRules: [],
    may: { fund, nav },
  })
  it('opens BO-61 to fund.manage and BO-62 to nav.manage, nothing to anyone else', () => {
    expect(opens(office(true, true), 'fund')).toBe(true)
    expect(opens(office(true, false), 'nav')).toBe(false)
    expect(opens(office(false, false), 'fund')).toBe(false)
    expect(opens(office(true, true), 'nav')).toBe(true)
    expect(opens(null, 'fund')).toBe(false)
    expect(opens('unavailable', 'nav')).toBe(false)
  })
})

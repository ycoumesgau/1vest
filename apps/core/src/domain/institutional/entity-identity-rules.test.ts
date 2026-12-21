import { describe, expect, it } from 'vitest'
import {
  mergeIdentity,
  missingOf,
  parseAnswers,
  proposalOf,
  sizesOf,
  validLei,
} from './entity-identity-rules'

/** A LEI with its check digits computed (ISO 7064 mod 97-10), from its first 18 characters. */
const lei = (base: string) => {
  let rest = 0
  for (const c of `${base}00`) {
    const digits = /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97
  }
  return `${base}${String(98 - rest).padStart(2, '0')}`
}

const DONE = {
  purpose: 'Détenir les participations du groupe.',
  businessCountries: 'France',
  regulated: 'no',
  listed: 'no',
  balanceSheet: 'above',
  turnover: 'below',
  equity: 'below',
} as const

describe('INV-62 answers (entity-identity-rules)', () => {
  it('checks a LEI by its format and its check digits', () => {
    const good = lei('969500DEMO00000000')
    expect(validLei(good)).toBe(true)
    expect(validLei(good.toLowerCase())).toBe(true)
    // One digit changed, the check fails; too short, the format does.
    expect(validLei(`${good.slice(0, 17)}${(Number(good[17]) + 1) % 10}${good.slice(18)}`)).toBe(
      false,
    )
    expect(validLei(good.slice(1))).toBe(false)
    expect(parseAnswers({ lei: 'ABC' })).toEqual({ refused: { lei: 'invalid' } })
    expect(parseAnswers({ lei: good.toLowerCase() })).toEqual({ answers: { lei: good } })
  })

  it('keeps what is typed, drops the blanks, refuses an unknown key or choice', () => {
    expect(parseAnswers({ purpose: '  Détenir  ', businessCountries: '   ' })).toEqual({
      answers: { purpose: 'Détenir' },
    })
    expect(parseAnswers({ legalName: 'X' })).toEqual({ refused: { legalName: 'unknown' } })
    expect(parseAnswers({ requestText: 'X' })).toEqual({ refused: { requestText: 'unknown' } })
    expect(parseAnswers({ regulated: 'maybe', balanceSheet: 'huge' })).toEqual({
      refused: { regulated: 'unknown_choice', balanceSheet: 'unknown_choice' },
    })
    expect(parseAnswers({ purpose: 'x'.repeat(301) })).toEqual({
      refused: { purpose: 'too_long' },
    })
    expect(parseAnswers(null)).toEqual({ refused: { answers: 'required' } })
  })

  it('drops what hangs on « Oui » once the answer is « Non »', () => {
    expect(
      parseAnswers({ regulated: 'no', regulator: 'ACPR', listed: 'yes', market: 'Euronext' }),
    ).toEqual({ answers: { regulated: 'no', listed: 'yes', market: 'Euronext' } })
  })

  it('names what is still owed, in the bar’s order, the thresholds proposed counting', () => {
    expect(missingOf({ ...DONE, businessCountries: undefined }, null)).toEqual([
      'businessCountries',
    ])
    expect(missingOf({ ...DONE, regulated: 'yes' }, null)).toEqual(['regulator', 'authorisation'])
    const { balanceSheet: _b, turnover: _t, equity: _e, ...rest } = DONE
    expect(missingOf(rest, null)).toEqual(['balanceSheet', 'turnover', 'equity'])
    expect(missingOf(rest, { year: 2025, balanceSheet: 'above', turnover: 'below' })).toEqual([
      'equity',
    ])
    expect(missingOf({ ...DONE, categoryRequest: { text: '', documentIds: [] } }, null)).toEqual([
      'requestText',
    ])
    // An answer wins over the accounts' proposal.
    expect(sizesOf({ balanceSheet: 'below' }, { year: 2025, balanceSheet: 'above' })).toEqual({
      balanceSheet: 'below',
      turnover: null,
      equity: null,
    })
  })

  it('proposes per se for a regulated entity or two thresholds, else not professional', () => {
    expect(proposalOf(DONE, null)).toEqual({
      category: 'retail',
      basis: 'none',
      reached: ['balanceSheet'],
    })
    expect(proposalOf({ ...DONE, turnover: 'above' }, null)).toMatchObject({
      category: 'per_se_professional',
      basis: 'size',
    })
    expect(proposalOf({ regulated: 'yes' }, null)).toMatchObject({
      category: 'per_se_professional',
      basis: 'regulated',
    })
    // Not regulated, a threshold unanswered: nothing to propose yet.
    expect(proposalOf({ ...DONE, equity: undefined }, null)).toBe(null)
  })

  it('keeps the register’s facts and replaces the answers whole', () => {
    expect(
      mergeIdentity(
        { legalName: 'Corbélie', answers: { purpose: 'Avant', lei: 'X' }, entityKind: 'holding' },
        { purpose: 'Après' },
      ),
    ).toEqual({ legalName: 'Corbélie', entityKind: 'holding', answers: { purpose: 'Après' } })
  })
})

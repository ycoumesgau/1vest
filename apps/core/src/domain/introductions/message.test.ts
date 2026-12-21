import { describe, expect, it } from 'vitest'
import { messageProblem } from './message'

/** Rule 9 on the free messages of « Être mis en relation » (#253). */
const FUNDS = ['1vest Yield Opportunities', 'VYO', 'VCE 3', 'Territoires & Industries']

describe('a message to the client', () => {
  it('passes with a phone number, a day, a time and a year', () => {
    expect(
      messageProblem(
        'Benoît vous appellera au 06 12 34 56 78, au 0612345678 ou au +33 4 72 00 00 00, le 3 décembre 2026 à 14 h 30, ou le 30.11.2026, dans 2 mois, au 12 rue de la République, 69002 Lyon.',
        FUNDS,
      ),
    ).toBe(null)
  })

  it('is refused with an amount written without a currency', () => {
    for (const m of [
      'un ticket de 50 000 sur ce fonds',
      'environ 50k',
      '1.200.000 au total',
      '50000 placés',
      "50'000 au total",
      '50\u2009000 au total',
      'un apport de 69002',
      '2 millions',
      '3,5 M',
    ]) {
      expect([m, messageProblem(m, FUNDS)]).toEqual([m, 'holds_an_amount'])
    }
  })

  it('is refused with a holding', () => {
    for (const m of ['vos 120 parts', '12 unités', '40 titres', '7 shares', '2 actions à mener']) {
      expect([m, messageProblem(m, FUNDS)]).toEqual([m, 'holds_a_holding'])
    }
  })

  it('passes when it holds neither an amount nor a fund', () => {
    expect(
      messageProblem(
        'Bonjour Inès, Benoît Lormel, du Cabinet Lormel Conseil à Lyon, vous contactera cette semaine. 1vest en Europe.',
        FUNDS,
      ),
    ).toBe(null)
  })

  it('is refused with an amount, told by its currency', () => {
    for (const m of [
      'Pour 50 000 € investis',
      'un ticket de 10k€',
      '25 000 EUR',
      'dix mille euros',
      'un euro',
    ]) {
      expect(messageProblem(m, FUNDS)).toBe('holds_an_amount')
    }
  })

  it('is refused when it names a fund, as whole words, whatever the case and accents', () => {
    for (const m of [
      'Au sujet du fonds vyo.',
      'Votre intérêt pour VCE 3',
      'Votre intérêt pour VCE3',
      'territoires et industries? non : Territoires & Industries',
    ]) {
      expect(messageProblem(m, FUNDS)).toBe('names_a_fund')
    }
    // A word that only contains a short name is no fund's name.
    expect(messageProblem('Les SAVYONS sont des fleurs', FUNDS)).toBe(null)
    expect(messageProblem('VCE 30 ans', FUNDS)).toBe(null)
  })
})

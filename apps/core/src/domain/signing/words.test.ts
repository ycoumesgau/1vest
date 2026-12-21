import { describe, expect, it } from 'vitest'
import { euroWords } from './words'

describe('an amount in words (INV-54)', () => {
  it('writes French as a legal amount', () => {
    const cases: [number, string][] = [
      [1_00, 'un euro'],
      [21_00, 'vingt et un euros'],
      [71_00, 'soixante et onze euros'],
      [80_00, 'quatre-vingts euros'],
      [81_00, 'quatre-vingt-un euros'],
      [91_00, 'quatre-vingt-onze euros'],
      [200_00, 'deux cents euros'],
      [201_00, 'deux cent un euros'],
      [1_000_00, 'mille euros'],
      [10_000_00, 'dix mille euros'],
      [50_000_00, 'cinquante mille euros'],
      [80_000_00, 'quatre-vingt mille euros'],
      [200_000_00, 'deux cent mille euros'],
      [1_250_000_00, 'un million deux cent cinquante mille euros'],
      [2_000_000_00, 'deux millions d’euros'],
      [12_345_67, 'douze mille trois cent quarante-cinq euros et soixante-sept centimes'],
      [1_01, 'un euro et un centime'],
    ]
    for (const [cents, words] of cases) expect(euroWords(cents, 'fr'), String(cents)).toBe(words)
  })

  it('writes English with British usage', () => {
    const cases: [number, string][] = [
      [1_00, 'one euro'],
      [50_000_00, 'fifty thousand euros'],
      [105_00, 'one hundred and five euros'],
      [1_005_00, 'one thousand and five euros'],
      [12_345_67, 'twelve thousand three hundred and forty-five euros and sixty-seven cents'],
    ]
    for (const [cents, words] of cases) expect(euroWords(cents, 'en'), String(cents)).toBe(words)
  })

  it('refuses what is not a whole amount', () => {
    expect(() => euroWords(1.5, 'fr')).toThrow()
    expect(() => euroWords(-1, 'fr')).toThrow()
  })
})

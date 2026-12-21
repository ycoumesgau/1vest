import { describe, expect, it } from 'vitest'
import { BIC, compactIban, ibanValid } from './iban'

describe('an IBAN and a BIC, as core checks them', () => {
  it('takes an IBAN whole at its country’s length with mod 97 at 1, and the demo’s zeros', () => {
    expect(
      [
        'FR76 3000 6000 0112 3456 7890 189',
        'fr51 0000 0000 0000 0000 0000 741',
        'FR00 0000 0000 0000 0000 0000 000',
        'BE68 5390 0754 7034',
        // A wrong key, a prefix, one more character, a country with no length, letters first.
        'FR76 3000 6000 0112 3456 7890 188',
        'FR76 3000 6000 0112 3456 7890 18',
        'FR76 3000 6000 0112 3456 7890 1890',
        'ZZ76 3000 6000 0112 3456 7890 189',
        'FR00 0000 0000 0000 0000 0000 001',
      ].map(ibanValid),
    ).toEqual([true, true, true, true, false, false, false, false, false])
    expect(compactIban(' fr76 3000\t6000 ')).toBe('FR7630006000')
    expect(
      ['AGRIFRPP', 'AGRIFRPPXXX', 'DEMOFRPPXXX', 'AGRI', 'AGR1FRPP', 'AGRIFRPPXX'].map((b) =>
        BIC.test(b),
      ),
    ).toEqual([true, true, true, false, false, false])
  })
})

import { describe, expect, it } from 'vitest'
import { proposedRib } from './bank-reading'
import { zerosCounted } from './fields'

// The demo's RIB carries the fictitious IBAN « FR00 0000 … 000 » (rule 9): a reading that counts
// one zero too few or too many proposed no IBAN, and the block stayed « À compléter » (J3's replay).
const FR = `FR${'0'.repeat(25)}`

describe('a fictitious IBAN read on its piece', () => {
  it('is proposed whole, its zeros counted again to its country’s length', () => {
    for (const read of [
      `FR${'0'.repeat(24)}`,
      FR,
      `FR${'0'.repeat(26)}`,
      'FR00 0000 0000 0000 0000 0000 00',
    ])
      expect(proposedRib({ iban: read, bic: null, accountHolder: null }).iban).toBe(FR)
  })

  it('leaves any other IBAN as read: a misread digit is never proposed', () => {
    expect(zerosCounted('FR76 3000 6000 0112 3456 7890 189')).toBe('FR7630006000011234567890189')
    expect(
      proposedRib({ iban: 'FR76 3000 6000 0112 3456 7890 188', bic: null, accountHolder: null })
        .iban,
    ).toBe(null)
    // A scrap of zeros is no IBAN read: refused by its check, as before.
    expect(zerosCounted('FR000')).toBe('FR000')
    expect(proposedRib({ iban: `FR${'0'.repeat(28)}`, bic: null, accountHolder: null }).iban).toBe(
      null,
    )
    // The seed's other demo accounts (a key of 00, then digits): read as they are, never as zeros.
    expect(zerosCounted('FR00 0000 0000 0000 0000 0000 045')).toBe('FR0000000000000000000000045')
    expect(
      proposedRib({ iban: 'FR00 0000 0000 0000 0000 0000 45', bic: null, accountHolder: null })
        .iban,
    ).toBe(null)
    // Zeros after a key that is not 00 are an account's, checked as such.
    expect(zerosCounted(`FR12${'0'.repeat(22)}`)).toBe(`FR12${'0'.repeat(22)}`)
    // A country without a known length keeps its zeros as read.
    expect(zerosCounted(`ZZ${'0'.repeat(20)}`)).toBe(`ZZ${'0'.repeat(20)}`)
  })
})

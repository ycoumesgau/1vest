// The form a held fund's lines say (D1 `Portefeuille`; D1 v254: closed funds held, the same rule).
import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { figuresOf, formOf, heldEltifMarkOf, legalFormOf } = await import('./positions')
const { texts } = await import('./text')

const x = texts('fr')

describe('a held fund’s form', () => {
  it('writes the form as published, evergreen said', () => {
    expect(formOf({ legalForm: 'FCPR fiscal', fundType: 'closed_ended' }, x)).toBe('FCPR fiscal')
    expect(formOf({ legalForm: 'FCPR', fundType: 'evergreen' }, x)).toBe('FCPR evergreen')
    expect(formOf(null, x)).toBe('')
  })

  it('writes an FCPR approved as an ELTIF « FCPR · ELTIF », an ELTIF with no French form as published', () => {
    const qfc = { legalForm: 'FCPR fiscal', fundType: 'closed_ended', isEltif: true }
    expect(formOf(qfc, x)).toBe('FCPR · ELTIF')
    const vyc = { legalForm: 'FIA étranger (Lux)', fundType: 'evergreen', isEltif: true }
    expect(formOf(vyc, x)).toBe('FIA étranger (Lux) evergreen')
  })

  it('dates a held FCPR approved as an ELTIF in short, and counts it under its line’s type (D1 v254)', () => {
    const qfc = {
      legalForm: 'FCPR fiscal',
      fundType: 'closed_ended',
      isEltif: true,
      eltifSince: '2020-06-02',
    }
    expect(heldEltifMarkOf(qfc, x)).toBe('ELTIF depuis le 02/06/2020')
    expect(heldEltifMarkOf({ ...qfc, eltifSince: null }, x)).toBe(undefined)
    expect(heldEltifMarkOf({ ...qfc, isEltif: false }, x)).toBe(undefined)
    // Only an FCPR's approval is dated: an ELTIF that is one by its form, or an FCPI, is not.
    const vyc = { legalForm: 'FIA étranger (Lux)', fundType: 'evergreen', isEltif: true }
    expect(heldEltifMarkOf({ ...vyc, eltifSince: '2023-01-01' }, x)).toBe(undefined)
    expect(heldEltifMarkOf({ ...qfc, legalForm: 'FCPI' }, x)).toBe(undefined)
    expect(legalFormOf(qfc)).toBe('FCPR\u00a0· ELTIF')
    expect(legalFormOf({ ...qfc, isEltif: false })).toBe('FCPR fiscal')
    expect(legalFormOf({ legalForm: 'FIA étranger (Lux)', isEltif: true })).toBe(
      'FIA étranger (Lux)',
    )
  })
})

describe('a position’s figures (foundations 4.4)', () => {
  // The worked example: 100,000 € paid in, 30,000 € received, units worth 105,000 €; here the
  // 30,000 € came back as 20,000 € of distributions and 10,000 € of a redemption paid.
  const example = {
    invested: 9_800_000,
    entryFees: 200_000,
    paidIn: 10_000_000,
    distributed: 2_000_000,
    redeemed: 1_000_000,
    value: 10_500_000,
    gain: 3_500_000,
    multiple: 1.35,
    dpi: 0.3,
    rvpi: 1.05,
    yearlyReturnBp: null,
  }

  it('equals the worked example in both views: received counts the redemption paid', () => {
    expect(figuresOf(example)).toEqual({
      value: 105_000,
      paid: 100_000,
      distributed: 30_000,
      gain: 35_000,
      dpi: 0.3,
      rvpi: 1.05,
      multiple: 1.35,
      rate: 'too-recent',
    })
  })

  it('says the rate « à date » until the fund is liquidated, « définitif » after', () => {
    const dated = { ...example, yearlyReturnBp: 812 }
    expect(figuresOf(dated).rate).toEqual({ value: 8.12, final: false })
    expect(figuresOf(dated, true).rate).toEqual({ value: 8.12, final: true })
  })
})

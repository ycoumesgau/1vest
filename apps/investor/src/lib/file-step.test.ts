import { describe, expect, it } from 'vitest'
import { bandLabel, proposedCountry, sectorLabel } from './file-step'

const plain = (text: string) => text.replace(/[  ]/g, ' ')

describe('the bands of INV-43 in words, from their codes (D1 6.75)', () => {
  it('reads the bounds a code tells, as the frame writes them', () => {
    expect(plain(bandLabel('under_25k', 'fr'))).toBe('Moins de 25 000 €')
    expect(plain(bandLabel('25k_to_50k', 'fr'))).toBe('De 25 000 à 50 000 €')
    expect(plain(bandLabel('300k_to_1m', 'fr'))).toBe('De 300 000 à 1 000 000 €')
    expect(plain(bandLabel('over_1m', 'fr'))).toBe('Plus de 1 000 000 €')
    expect(bandLabel('none', 'fr')).toBe('Aucun')
    expect(bandLabel('over_300k', 'en')).toBe('Over €300,000')
    expect(bandLabel('5k_to_10k', 'en')).toBe('€5,000 to €10,000')
  })
  it('keeps the euro sign with its amount, and shows a code of another form as it is', () => {
    expect(bandLabel('under_25k', 'fr').endsWith(' €')).toBe(true)
    expect(bandLabel('between_two', 'fr')).toBe('between_two')
  })
})

describe('the sectors of INV-43 (D1 6.75)', () => {
  it('names a sector in plain words, and a sector compliance added by its code', () => {
    expect(sectorLabel('naf_j', 'fr')).toBe('Information et communication')
    expect(sectorLabel('crypto_assets', 'en')).toBe('Crypto-assets')
    expect(sectorLabel('new_sector', 'fr')).toBe('new_sector')
  })
})

describe('the country INV-44 proposes (D1 `ResidenceFiscale`)', () => {
  it('is the tax address’s when INV-42 gave one apart, else the home address’s', () => {
    const contact = { address: { country: 'FR' } }
    expect(proposedCountry({}, contact)).toBe('FR')
    expect(proposedCountry({ sameAddress: true }, contact)).toBe('FR')
    expect(proposedCountry({ sameAddress: false, taxAddress: { country: 'BE' } }, contact)).toBe(
      'BE',
    )
    expect(proposedCountry({ sameAddress: false }, contact)).toBeNull()
    expect(proposedCountry({}, {})).toBeNull()
  })
})

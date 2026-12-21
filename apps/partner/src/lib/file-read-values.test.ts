// PAR-24 (#933): what a piece read gives the adviser's fields.
import { describe, expect, it } from 'vitest'
import { bankRead, contactRead, identityRead } from './file-read-values'

const COMMUNES = [{ code: '69123', name: 'Lyon', department: { code: '69', name: 'Rhône' } }]

describe('the values of a piece read, as the fields write them', () => {
  it('identity: days by day, month, year; the commune of a birth in France; nothing unsure', () => {
    expect(
      identityRead(
        {
          type: 'passport',
          number: 'DEMO1',
          issuedOn: '2022-05-12',
          expiresOn: null,
          civility: 'Mme',
          birthDate: '1984-07-22',
          birthCountry: 'FR',
          birthPlace: 'LYON',
        },
        COMMUNES,
      ),
    ).toEqual({
      docType: 'passport',
      docNumber: 'DEMO1',
      issuedOn: '12/05/2022',
      civility: 'Mme',
      birthDate: '22/07/1984',
      birthPlace: JSON.stringify({ country: 'FR', commune: '69123', department: '69', city: '' }),
    })
    expect(identityRead({ birthCountry: 'BE', birthPlace: 'Liège' }, COMMUNES).birthPlace).toBe(
      JSON.stringify({ country: 'BE', commune: null, department: null, city: 'Liège' }),
    )
    expect('birthPlace' in identityRead({ birthPlace: 'Lyon' }, COMMUNES)).toBe(false)
    // A commune no one name designates: the place is left to choose, not half read.
    expect(
      'birthPlace' in identityRead({ birthCountry: 'FR', birthPlace: 'Lyon 2e' }, COMMUNES),
    ).toBe(false)
  })

  it('address: a kind of proof the step offers, the day of the proof', () => {
    expect(
      contactRead({ line1: '8 rue de l’Essai', type: 'energy_bill', date: '2026-10-28' }, [
        'energy_bill',
      ]),
    ).toEqual({ line1: '8 rue de l’Essai', proofType: 'energy_bill', proofDate: '28/10/2026' })
    expect('proofType' in contactRead({ type: 'payslip' }, ['energy_bill'])).toBe(false)
  })

  it('RIB: the IBAN by fours, the holder', () => {
    expect(
      bankRead({ iban: 'FR7630006000011234567890189', bic: 'X', accountHolder: 'M. R' }),
    ).toEqual({
      iban: 'FR76 3000 6000 0112 3456 7890 189',
      accountHolder: 'M. R',
    })
  })
})

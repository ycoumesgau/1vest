import { describe, expect, it } from 'vitest'
import {
  proposedPhone,
  proposedReceived,
  proposedResidences,
  proposedSituation,
  type ReceivedLists,
} from './received-reading'

describe('the mobile a received piece gives (D3 v128)', () => {
  it.each([
    ['06 12 34 56 78', '+33612345678'],
    ['07.12.34.56.78', '+33712345678'],
    ['0033 6 12 34 56 78', '+33612345678'],
    ['+33 (0)6 12 34 56 78', '+33612345678'],
    ['+33 6 12 34 56 78', '+33612345678'],
    ['+32 475 12 34 56', '+32475123456'],
  ])('proposes %s as %s', (written, kept) => {
    expect(proposedPhone(written)).toBe(kept)
  })

  it.each([
    // A landline is no mobile.
    '01 23 45 67 89',
    '+33 1 23 45 67 89',
    // A national number of another country is not French: no country is guessed.
    '0475 12 34 56',
    // An overseas mobile has its own country code (+262 for « 0692 », Réunion).
    '0692 12 34 56',
    '0639 12 34 56',
    'appelez-moi',
    '',
  ])('proposes nothing for %s', (written) => {
    expect(proposedPhone(written)).toBeNull()
  })

  it('reads a national number as French only when the address read is in France or says none', () => {
    expect([
      proposedPhone('079 123 45 67', 'CH'),
      proposedPhone('06 12 34 56 78', 'FR'),
      proposedPhone('+41 79 123 45 67', 'CH'),
    ]).toEqual([null, '+33612345678', '+41791234567'])
  })

  it('takes the country from the address read in the same piece', () => {
    const read = (country: string) =>
      proposedReceived(
        {
          sentOn: null,
          address: {
            line1: 'Rue du Rhône 1',
            line2: null,
            postalCode: '1204',
            city: 'Genève',
            country,
          },
          phone: '079 123 45 67',
        },
        new Date('2026-11-30T12:00:00Z'),
      ).phone
    expect([read('CH'), read('FR')]).toEqual([null, '+33791234567'])
  })
})

describe('the tax numbers and the company a received piece gives (#340, D3 v128)', () => {
  it('proposes a French number only of 13 digits, any other as written, each cut to its field', () => {
    expect(
      proposedResidences([
        { country: 'FR', tin: '1234 567 890 12' },
        { country: 'BE', tin: '12.34.56-789.01' },
      ]),
    ).toEqual([
      { country: 'FR', tin: null },
      { country: 'BE', tin: '12.34.56-789.01' },
    ])
    expect(proposedResidences([{ country: 'FR', tin: '12 34 567 890 123' }])).toEqual([
      { country: 'FR', tin: '12 34 567 890 123' },
    ])
    expect(proposedResidences([{ country: 'DE', tin: '9'.repeat(60) }])?.[0]?.tin).toBe(
      '9'.repeat(40),
    )
  })

  it('cuts the company as the block keeps it', () => {
    const lists = {
      professionalStatuses: [],
      sectors: [],
      bands: { income: [], netWealth: [], financialAssets: [], debtService: [] },
      origins: [],
    } as unknown as ReceivedLists
    expect(proposedSituation({ company: 'B'.repeat(250) }, lists)?.company).toBe('B'.repeat(200))
  })
})

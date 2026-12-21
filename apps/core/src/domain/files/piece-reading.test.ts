import { describe, expect, it } from 'vitest'
import { FILE_DEFAULTS } from './parameters'
import { type PieceContext, type PieceRead, proposeFor, sameHolder } from './piece-reading'

const read = (over: Partial<PieceRead> = {}): PieceRead => ({
  legible: true,
  complete: true,
  type: 'passport',
  name: 'Camille DURAND',
  birthDate: '1980-05-04',
  issuingCountry: 'FR',
  issuedOn: '2020-01-10',
  expiresOn: '2030-01-09',
  documentDate: null,
  postalCode: null,
  ...over,
})
const ctx = (over: Partial<PieceContext> = {}): PieceContext => ({
  names: ['Durand'],
  birthDate: '1980-05-04',
  postalCode: '69003',
  submittedOn: '2026-11-30',
  proofMonths: 3,
  idCardExtension: true,
  validity: FILE_DEFAULTS.validity,
  newFile: true,
  ...over,
})

describe('the reading of a piece', () => {
  it('matches a name read to the holder’s, accents and case aside', () => {
    expect(sameHolder('Camille DURAND', ['Durand'])).toBe(true)
    expect(sameHolder('Hélène Lefèvre-Morin', ['lefevre morin'])).toBe(true)
    expect(sameHolder('Camille Durandeau', ['Durand'])).toBe(false)
    expect(sameHolder('Hélène Lefèvre Dupont', ['Lefèvre-Morin'])).toBe(false)
    expect(sameHolder('Camille Martin', ['Durand', 'Martin'])).toBe(true)
    expect(sameHolder('Camille Martin', ['  '])).toBe(false)
  })

  it('proposes the panel’s reasons in its order', () => {
    const kind = 'identity_document'
    expect(proposeFor(kind, read(), ctx())).toEqual({
      decision: 'accept',
      reason: null,
      rule: 'conform',
      warning: null,
      missing: [],
      // What it read that the line may keep: never the name, the birth date, the address.
      facts: {
        type: 'passport',
        issuedOn: '2020-01-10',
        expiresOn: '2030-01-09',
        documentDate: null,
      },
    })
    // Each rule, and the one before it wins.
    expect(proposeFor(kind, read({ legible: false, complete: false }), ctx())).toMatchObject({
      reason: 'illegible',
      rule: 'legibility',
    })
    expect(proposeFor(kind, read({ complete: false, type: 'tax_notice' }), ctx())).toMatchObject({
      reason: 'incomplete',
      rule: 'completeness',
    })
    expect(proposeFor(kind, read({ type: 'tax_notice', name: 'X' }), ctx())).toMatchObject({
      reason: 'wrong_type',
      rule: 'expected_type',
    })
    expect(
      proposeFor(kind, read({ name: 'Paul Martin', birthDate: '1990-01-01' }), ctx()),
    ).toMatchObject({ reason: 'wrong_person', rule: 'holder_name' })
    expect(proposeFor(kind, read({ birthDate: '1980-05-05' }), ctx())).toMatchObject({
      reason: 'declaration_mismatch',
      rule: 'birth_date',
    })
    expect(proposeFor(kind, read({ expiresOn: '2026-11-29' }), ctx())).toMatchObject({
      decision: 'reject',
      reason: 'expired',
      rule: 'validity',
    })
    // What the engine could not say proposes no acceptance (BO-41), and says what it lacked.
    expect(
      proposeFor(
        kind,
        read({ legible: null, complete: null, type: null, name: null, birthDate: null }),
        ctx(),
      ),
    ).toMatchObject({
      decision: null,
      reason: null,
      rule: 'unread',
      missing: ['legibility', 'type'],
    })
    expect(proposeFor(kind, read({ expiresOn: null }), ctx())).toMatchObject({
      decision: null,
      missing: ['date'],
    })
    // What it read against the piece still proposes its refusal.
    expect(proposeFor(kind, read({ legible: null, name: 'Paul Martin' }), ctx()).reason).toBe(
      'wrong_person',
    )
    // A kind held to no type takes any.
    expect(proposeFor('other', read({ type: null }), ctx()).decision).toBe('accept')
  })

  it('extends a French identity card of 2004 to 2013, as BO-94 says', () => {
    const card = read({
      type: 'identity_card',
      issuedOn: '2012-03-01',
      expiresOn: '2022-02-28',
    })
    expect(proposeFor('identity_document', card, ctx()).decision).toBe('accept')
    expect(proposeFor('identity_document', card, ctx({ idCardExtension: false })).reason).toBe(
      'expired',
    )
  })

  it('holds home insurance and a register extract to their own rows, each its reason (BO-94)', () => {
    const v = FILE_DEFAULTS.validity
    const insurance = read({ type: 'home_insurance', documentDate: '2026-05-01' })
    // Seven months old: past the bills' three, within insurance's own twelve once BO-94 says so.
    expect(v.homeInsuranceMonths).toBe(3)
    expect(proposeFor('proof_of_address', insurance, ctx()).reason).toBe('too_old')
    const twelve = ctx({ validity: { ...v, homeInsuranceMonths: 12 } })
    expect(proposeFor('proof_of_address', insurance, twelve).decision).toBe('accept')
    const bill = read({ type: 'utility_bill', documentDate: '2026-05-01' })
    expect(proposeFor('proof_of_address', bill, twelve).reason).toBe('too_old')
    // A register extract is dated now: past its months refused, undated no proposal.
    const extract = read({
      type: 'company_register_extract',
      name: null,
      birthDate: null,
      documentDate: '2026-07-01',
    })
    expect(proposeFor('company_register_extract', extract, ctx()).reason).toBe('too_old')
    const six = ctx({ validity: { ...v, registerExtractMonths: 6 } })
    expect(proposeFor('company_register_extract', extract, six).decision).toBe('accept')
    expect(
      proposeFor('company_register_extract', { ...extract, documentDate: null }, ctx()).missing,
    ).toEqual(['date'])
    // The reason each row proposes is BO-94's.
    const reasons = { ...v.reasons, bills: 'incomplete' as const, identity: 'wrong_type' as const }
    expect(proposeFor('proof_of_address', bill, ctx({ validity: { ...v, reasons } })).reason).toBe(
      'incomplete',
    )
    const expired = read({ type: 'passport', expiresOn: '2026-01-01' })
    expect(
      proposeFor('identity_document', expired, ctx({ validity: { ...v, reasons } })).reason,
    ).toBe('wrong_type')
  })

  it('refuses a proof of address past BO-94’s age, but never the latest tax notice', () => {
    const bill = read({ type: 'utility_bill', documentDate: '2026-08-29' })
    expect(proposeFor('proof_of_address', bill, ctx())).toMatchObject({
      reason: 'too_old',
      rule: 'proof_months',
    })
    expect(
      proposeFor(
        'proof_of_address',
        read({ type: 'utility_bill', documentDate: '2026-08-30' }),
        ctx(),
      ).decision,
    ).toBe('accept')
    expect(proposeFor('proof_of_address', bill, ctx({ proofMonths: 6 })).decision).toBe('accept')
    // Measured at its submission, not on the day it is read.
    expect(proposeFor('proof_of_address', bill, ctx({ submittedOn: '2026-11-29' })).decision).toBe(
      'accept',
    )
    // Undated, it gets no proposal; of another postal code than the file's, it is refused.
    expect(proposeFor('proof_of_address', read({ type: 'utility_bill' }), ctx()).missing).toEqual([
      'date',
    ])
    expect(
      proposeFor(
        'proof_of_address',
        read({ type: 'utility_bill', documentDate: '2026-11-01', postalCode: '75008' }),
        ctx(),
      ),
    ).toMatchObject({ reason: 'declaration_mismatch', rule: 'address' })
    expect(
      proposeFor(
        'proof_of_address',
        read({ type: 'utility_bill', documentDate: '2026-11-01', postalCode: ' 69 003' }),
        ctx(),
      ).decision,
    ).toBe('accept')
    const notice = read({ type: 'tax_notice', documentDate: '2025-08-01', incomeYear: 2025 })
    expect(proposeFor('proof_of_address', notice, ctx())).toMatchObject({
      decision: 'accept',
      rule: 'conform',
    })
  })

  it('holds a tax notice to the latest received, by its year of income (D3 v191)', () => {
    const v = FILE_DEFAULTS.validity
    const notice = (incomeYear: number | null) =>
      read({ type: 'tax_notice', documentDate: '2023-08-01', incomeYear })
    const on = (day: string, over: Partial<PieceContext> = {}) => ctx({ submittedOn: day, ...over })
    // On 07/12/2026: 2025's income holds, whatever the notice's date; 2024's is too old.
    expect(proposeFor('proof_of_address', notice(2025), on('2026-12-07')).decision).toBe('accept')
    expect(proposeFor('proof_of_address', notice(2024), on('2026-12-07'))).toMatchObject({
      decision: 'reject',
      reason: v.reasons.tax_notice,
      rule: 'latest_notice',
    })
    // The year before holds until 30 September, while this year's are sent.
    expect(proposeFor('proof_of_address', notice(2024), on('2026-09-30')).decision).toBe('accept')
    expect(proposeFor('proof_of_address', notice(2024), on('2026-10-01')).decision).toBe('reject')
    expect(proposeFor('proof_of_address', notice(2023), on('2026-03-01')).decision).toBe('reject')
    // BO-94's reason for its row; an update warns; no year read, no proposal.
    const own = { ...v, reasons: { ...v.reasons, tax_notice: 'wrong_type' as const } }
    expect(
      proposeFor('proof_of_address', notice(2024), on('2026-12-07', { validity: own })).reason,
    ).toBe('wrong_type')
    expect(
      proposeFor('proof_of_address', notice(2024), on('2026-12-07', { newFile: false })),
    ).toMatchObject({ decision: 'accept', warning: 'too_old', rule: 'latest_notice' })
    // No year read, or one not yet taxed (a misread), no proposal.
    for (const year of [null, 2026, 2027]) {
      expect(proposeFor('proof_of_address', notice(year), on('2026-12-07'))).toMatchObject({
        decision: null,
        missing: ['date'],
      })
    }
  })

  it('accepts with a warning what holds for an update but not for a new file', () => {
    expect(
      proposeFor('identity_document', read({ expiresOn: '2026-01-01' }), ctx({ newFile: false })),
    ).toMatchObject({ decision: 'accept', reason: null, rule: 'validity', warning: 'expired' })
    expect(
      proposeFor(
        'proof_of_address',
        read({ type: 'utility_bill', documentDate: '2026-01-01' }),
        ctx({ newFile: false }),
      ),
    ).toMatchObject({ decision: 'accept', reason: null, rule: 'proof_months', warning: 'too_old' })
  })
})

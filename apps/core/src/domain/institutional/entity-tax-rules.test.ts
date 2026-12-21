import { describe, expect, it } from 'vitest'
import {
  parseTaxAnswers,
  proposeStatus,
  statusOf,
  taxFingerprint,
  taxMissingOf,
  validGiin,
} from './entity-tax-rules'

describe('INV-65 rules', () => {
  it('checks a GIIN’s format only: 19 characters, three dots', () => {
    expect(validGiin('A1B2C3.D4E5F.SL.123')).toBe(true)
    expect(validGiin(' a1b2c3.d4e5f.sl.123 ')).toBe(true)
    expect(validGiin('A1B2C3D4E5FSL123')).toBe(false)
    expect(validGiin('98Q96B.00000.L1.250')).toBe(true)
    expect(validGiin('A1B2C3.D4E5F.S-.123')).toBe(false)
    expect(validGiin('A1B2C3.D4E5F.SL.12A')).toBe(false)
  })

  it('leads the three answers to a status', () => {
    expect(
      statusOf({ financialInstitution: 'yes', investmentIncome: null, investmentAssets: null }),
    ).toBe('financial_institution')
    expect(
      statusOf({ financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'yes' }),
    ).toBe('passive_nfe')
    expect(
      statusOf({ financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'no' }),
    ).toBe('active_nfe')
    expect(
      statusOf({ financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: null }),
    ).toBeNull()
    expect(
      statusOf({ financialInstitution: null, investmentIncome: 'no', investmentAssets: 'no' }),
    ).toBeNull()
  })

  it('proposes question 1 from the activity, 2 and 3 from the accounts read, or says why not', () => {
    expect(proposeStatus({ activityCode: null, accountsFiled: true, accountsYear: 2025 })).toEqual({
      reason: 'activity_missing',
    })
    expect(
      proposeStatus({ activityCode: '64.20Z', accountsFiled: false, accountsYear: null }),
    ).toEqual({ reason: 'accounts_missing' })
    expect(
      proposeStatus({ activityCode: '64.20Z', accountsFiled: true, accountsYear: null }),
    ).toEqual({ reason: 'accounts_unread' })
    // The accounts read without their income or their assets: the two questions not proposed.
    expect(
      proposeStatus({
        activityCode: '70.10Z',
        accountsFiled: true,
        accountsYear: 2025,
        investmentIncome: 'yes',
      }),
    ).toEqual({ reason: 'accounts_unread' })
    const answers = (code: string, income: 'yes' | 'no', assets: 'yes' | 'no') => {
      const p = proposeStatus({
        activityCode: code,
        accountsFiled: true,
        accountsYear: 2025,
        investmentIncome: income,
        investmentAssets: assets,
      })
      return 'answers' in p ? p.answers : null
    }
    expect(answers('70.10Z', 'yes', 'yes')).toEqual({
      financialInstitution: 'no',
      investmentIncome: 'yes',
      investmentAssets: 'yes',
    })
    // The accounts, not the activity, answer questions 2 and 3.
    expect(answers('70.10Z', 'no', 'yes')).toEqual({
      financialInstitution: 'no',
      investmentIncome: 'no',
      investmentAssets: 'yes',
    })
    expect(answers('62.01Z', 'yes', 'no')?.investmentIncome).toBe('yes')
    // A financial institution by its activity, whatever its accounts say.
    expect(
      proposeStatus({ activityCode: '66.30Z', accountsFiled: true, accountsYear: 2025 }),
    ).toMatchObject({ answers: { financialInstitution: 'yes' } })
  })

  it('keeps only the second reason’s explanation, and a number over a reason', () => {
    const parsed = parseTaxAnswers({
      residences: [
        { country: 'FR', tin: ' 123 ', noTin: { reason: 'not_issued' } },
        { country: 'BE', noTin: { reason: 'not_issued', text: 'ignoré' } },
        { country: 'DE', noTin: { reason: 'cannot_obtain', text: ' Demande en cours. ' } },
      ],
    })
    expect(parsed).toEqual({
      answers: {
        residences: [
          { country: 'FR', tin: '123' },
          { country: 'BE', noTin: { reason: 'not_issued' } },
          { country: 'DE', noTin: { reason: 'cannot_obtain', text: 'Demande en cours.' } },
        ],
      },
    })
  })

  it('counts the questions left, and stops an American entity', () => {
    const base = {
      registerCountry: 'FR',
      proposal: { reason: 'activity_missing' as const },
      confirmed: null,
      controlling: { state: 'graph_pending' as const },
    }
    expect(
      taxMissingOf({ ...base, answers: { residences: [{ tin: '1' }] } }).map((m) => m.key),
    ).toEqual(['questions'])
    expect(taxMissingOf({ ...base, answers: { residences: [{ tin: '1' }] } })[0]).toEqual({
      key: 'questions',
      count: 3,
    })
    expect(taxMissingOf({ ...base, answers: { us: 'yes' } })).toEqual([{ key: 'us_entity' }])
  })

  it('fingerprints what the form says, not who signs it', () => {
    const a = taxFingerprint({ us: 'no', signerId: 'x' }, 'active_nfe')
    expect(taxFingerprint({ us: 'no', signerId: 'y' }, 'active_nfe')).toBe(a)
    expect(taxFingerprint({ us: 'no' }, 'passive_nfe')).not.toBe(a)
    // The controlling persons it prints, for a passive entity: a name or a country changed.
    const persons = (country: string) => ({
      state: 'list' as const,
      persons: [
        { personId: 'p', name: 'Aurélie', shareBp: 4800, basis: 'capital' as const, country },
      ],
    })
    const passive = taxFingerprint({ us: 'no' }, 'passive_nfe', persons('FR'))
    expect(taxFingerprint({ us: 'no' }, 'passive_nfe', persons('BE'))).not.toBe(passive)
    expect(taxFingerprint({ us: 'no' }, 'active_nfe', persons('BE'))).toBe(
      taxFingerprint({ us: 'no' }, 'active_nfe', persons('FR')),
    )
  })
})

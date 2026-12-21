import { describe, expect, it } from 'vitest'
import type { CompanyTax } from './company-core'
import {
  answersForStatus,
  statusOfKind,
  statusOfQuestions,
  taxAnswersToSave,
  taxProposal,
  validGiin,
} from './company-tax'

const tax = (
  over: Partial<CompanyTax> = {},
): Pick<CompanyTax, 'answers' | 'proposal'> & CompanyTax =>
  ({
    savedAt: null,
    answers: {},
    register: { country: 'FR', tin: '900000025' },
    residences: [],
    questions: { financialInstitution: null, investmentIncome: null, investmentAssets: null },
    proposal: { reason: 'accounts_missing' },
    taxStatus: null,
    confirmed: null,
    controlling: { state: 'graph_pending' },
    missing: [],
    can: { fill: true, edit: true, confirm: true },
    ...over,
  }) as CompanyTax

/** PAR-22 step 4 (D2 v198 `PAR-22-societe-etats` 3): the three cards stand for INV-65's answers. */
describe("the company's tax status", () => {
  it('reads the status of three answers as core does', () => {
    expect([
      statusOfQuestions({ financialInstitution: 'yes' }),
      statusOfQuestions({
        financialInstitution: 'no',
        investmentIncome: 'no',
        investmentAssets: 'no',
      }),
      statusOfQuestions({
        financialInstitution: 'no',
        investmentIncome: 'yes',
        investmentAssets: 'no',
      }),
      statusOfQuestions({ financialInstitution: 'no', investmentIncome: 'no' }),
      statusOfQuestions({}),
    ]).toEqual(['financial_institution', 'active_nfe', 'passive_nfe', null, null])
  })

  it("proposes the accounts' status first, else the nature's", () => {
    const read = tax({
      proposal: {
        answers: { financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'no' },
        activityCode: '70.10Z',
        year: 2025,
      },
    })
    expect(taxProposal(read, 'holding')).toEqual({
      from: 'accounts',
      status: 'active_nfe',
      year: 2025,
    })
    expect(taxProposal(tax(), 'holding')).toEqual({
      from: 'kind',
      status: 'passive_nfe',
      kind: 'holding',
    })
    expect([statusOfKind('operating'), statusOfKind('regulated'), statusOfKind('other')]).toEqual([
      'active_nfe',
      'financial_institution',
      null,
    ])
    expect(taxProposal(tax(), null)).toBeNull()
  })

  it('keeps the answers that already make an entity passive, else « Oui » to both', () => {
    const client = tax({
      answers: { financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'yes' },
    })
    expect(answersForStatus('passive_nfe', client, '')).toEqual({
      financialInstitution: 'no',
      investmentIncome: 'no',
      investmentAssets: 'yes',
    })
    // An active entity's answers do not make it passive: both « Oui ».
    const active = tax({
      answers: { financialInstitution: 'no', investmentIncome: 'no', investmentAssets: 'no' },
    })
    expect(answersForStatus('passive_nfe', active, '')).toEqual({
      financialInstitution: 'no',
      investmentIncome: 'yes',
      investmentAssets: 'yes',
    })
  })

  it('sends the GIIN with the financial institution only, upper case', () => {
    expect(answersForStatus('financial_institution', tax(), ' ab12cd.ef345.gh.678 ')).toEqual({
      financialInstitution: 'yes',
      giin: 'AB12CD.EF345.GH.678',
    })
    expect([
      validGiin('ab12cd.ef345.gh.678'),
      validGiin('AB12CD.EF345.GH.67A'),
      validGiin(''),
    ]).toEqual([true, false, false])
  })

  it('saves the answers whole: the residences, the persons and the signer kept, the old status gone', () => {
    const before = tax({
      answers: {
        residences: [{ country: 'FR', tin: '900000025' }],
        controlling: [{ personId: 'p1', tin: '1' }],
        signerId: 'p1',
        us: 'no',
        financialInstitution: 'yes',
        giin: 'AB12CD.EF345.GH.678',
      },
    })
    expect(taxAnswersToSave(before, { us: 'no', status: 'active_nfe', giin: '' })).toEqual({
      residences: [{ country: 'FR', tin: '900000025' }],
      controlling: [{ personId: 'p1', tin: '1' }],
      signerId: 'p1',
      us: 'no',
      financialInstitution: 'no',
      investmentIncome: 'no',
      investmentAssets: 'no',
    })
  })
})

import { describe, expect, it } from 'vitest'
import { type Context, DEFAULT_RULES, invalidRules, kindsFor } from './requirements'

/** The rules of the generated list (foundations 4.3; investor PRD 10.2, INV-41 to INV-45). */
const base: Context = {
  holderType: 'person',
  entityKind: null,
  country: 'FR',
  nationalities: 1,
  vigilance: 'standard',
}
const kinds = (c: Partial<Context>) => kindsFor({ ...base, ...c }).map((r) => r.kind)

describe('the generated requirements', () => {
  it('ask a person three documents, a second identity and the origin of wealth by rule', () => {
    expect(kinds({})).toEqual(['identity_document', 'proof_of_address', 'bank_statement_header'])
    expect(kinds({ nationalities: 2 }).includes('second_identity_document')).toBe(true)
    expect(kinds({ vigilance: 'enhanced' }).includes('wealth_origin_evidence')).toBe(true)
    expect(kinds({ vigilance: 'simplified' }).includes('wealth_origin_evidence')).toBe(false)
  })

  it('ask an entity the ten of PRD 10.2, plus those of its kind, country and vigilance', () => {
    const entity = (c: Partial<Context>) => kinds({ holderType: 'legal_entity', ...c })
    expect(entity({ entityKind: 'operating' }).length).toBe(10)
    expect(entity({ entityKind: 'operating' }).includes('identity_document')).toBe(false)
    expect(entity({ entityKind: 'holding' }).includes('share_register')).toBe(true)
    expect(entity({ entityKind: 'listed' }).includes('proof_of_listing')).toBe(true)
    expect(entity({ entityKind: 'regulated' }).includes('proof_of_authorisation')).toBe(true)
    expect(entity({ entityKind: 'investment_fund' }).length).toBe(15)
    expect(entity({ entityKind: 'operating', country: 'LU' }).includes('translations')).toBe(true)
    expect(
      entity({ entityKind: 'operating', vigilance: 'enhanced' }).includes(
        'beneficial_owners_wealth_origin_evidence',
      ),
    ).toBe(true)
  })

  it('ask a holding with dismembered shares the deed and the clause on voting rights', () => {
    const holding = (dismemberedShares: boolean) =>
      kinds({ holderType: 'legal_entity', entityKind: 'holding', dismemberedShares })
    expect(holding(false).includes('dismemberment_deed')).toBe(false)
    expect(
      ['dismemberment_deed', 'voting_rights_clause'].every((k) => holding(true).includes(k)),
    ).toBe(true)
  })

  it('apply a rule naming funds to the orders in those funds only, not to the file', () => {
    const FUND = '00000000-0000-4000-8000-000000000001'
    const rules = [
      ...DEFAULT_RULES,
      { code: 'fund.extra', kind: 'investor_letter', holderType: 'person' as const, funds: [FUND] },
    ]
    const of = (fundId: string | null) => kindsFor({ ...base, fundId }, rules).map((r) => r.kind)
    expect(of(null).includes('investor_letter')).toBe(false)
    expect(of(FUND)).toEqual(['investor_letter'])
    expect(of('00000000-0000-4000-8000-000000000002')).toEqual([])
  })

  it('hold rules as data that a check accepts or names the faulty field of', () => {
    expect(invalidRules(DEFAULT_RULES)).toBe(null)
    expect(invalidRules([])).toEqual({ value: 'a_list_of_1_to_200_rules' })
    expect(invalidRules([{ code: 'x', kind: 'y', holderType: 'robot' }])).toEqual({
      '0.holderType': 'invalid',
    })
    expect(
      invalidRules([{ code: 'x', kind: 'y', holderType: 'person', vigilance: ['extreme'] }]),
    ).toEqual({ '0.vigilance': 'invalid' })
    expect(invalidRules([{ code: 'x', kind: 'y', holderType: 'person', when: 'always' }])).toEqual({
      '0.when': 'invalid',
    })
    expect(
      invalidRules([{ code: 'x', kind: 'y', holderType: 'person', funds: ['not-a-fund'] }]),
    ).toEqual({ '0.funds': 'invalid' })
  })
})

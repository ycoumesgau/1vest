import { describe, expect, it } from 'vitest'
import { candidatesOf, closesCycle, type RuleLink } from './rules'

/** D3 v174 `BO-42-entite`: Corbélie Participations SAS, held 80 % by SC Montclar Patrimoine. */
const SAS = 'sas'
const SC = 'sc'
const link = (
  id: string,
  from: string,
  to: string,
  type: RuleLink['type'],
  percentBp: number | null,
  status: RuleLink['status'] = 'validated',
): RuleLink => ({
  id,
  fromPersonId: from.startsWith('p:') ? from : null,
  fromOrganisationId: from.startsWith('p:') ? null : from,
  toOrganisationId: to,
  type,
  percentBp,
  status,
})
const corbelie = (bastien: RuleLink['status'] = 'proposed') => [
  link('hu', 'p:hugues', SC, 'usufruct', 6000),
  link('au', 'p:aurelie', SC, 'bare_ownership', 6000),
  link('ba', 'p:bastien', SC, 'owns_capital', 4000, bastien),
  link('sc', SC, SAS, 'owns_capital', 8000),
  link('hs', 'p:hugues', SAS, 'owns_capital', 2000),
  link('lr', 'p:hugues', SAS, 'legal_representative', null),
]

describe('candidatesOf', () => {
  it('finds 68 % and 48 % as drawn, dismembered shares counting for both, the proposed apart', () => {
    const { candidates, pending } = candidatesOf(SAS, corbelie())
    expect(candidates.map((c) => [c.personId, c.shareBp, c.basis])).toEqual([
      ['p:hugues', 6800, 'capital'],
      ['p:aurelie', 4800, 'capital'],
    ])
    expect(candidates[0]?.paths).toEqual([['hu', 'sc'], ['hs']])
    expect(candidates[0]?.linkIds).toEqual(['hs', 'hu', 'sc'])
    expect(pending).toEqual(['p:bastien'])
  })

  it('leaves a link declared by the team or back with it to correct out, its person apart', () => {
    for (const status of ['declared', 'to_correct'] as const) {
      const { candidates, pending } = candidatesOf(SAS, corbelie(status))
      expect(candidates.some((c) => c.personId === 'p:bastien')).toBe(false)
      expect(pending).toEqual(['p:bastien'])
    }
  })

  it('counts a link once validated: 40 % of 80 % is 32 %', () => {
    const { candidates, pending } = candidatesOf(SAS, corbelie('validated'))
    expect(candidates.find((c) => c.personId === 'p:bastien')?.shareBp).toBe(3200)
    expect(pending).toEqual([])
  })

  it('leaves exactly 25 % out, and sums several chains', () => {
    const exact = candidatesOf(SAS, [link('a', 'p:a', SAS, 'owns_capital', 2500)])
    expect(exact.candidates).toEqual([])
    const summed = candidatesOf(SAS, [
      link('a', 'p:a', SAS, 'owns_capital', 1500),
      link('b', 'p:a', SC, 'owns_capital', 5000),
      link('c', SC, SAS, 'owns_capital', 2100),
    ])
    expect(summed.candidates.map((c) => c.shareBp)).toEqual([2550])
  })

  it('follows voting rights into an entity that has them, capital elsewhere', () => {
    const { candidates } = candidatesOf(SAS, [
      link('k', 'p:a', SAS, 'owns_capital', 2000),
      link('v', 'p:a', SAS, 'owns_voting_rights', 5100),
      link('w', 'p:b', SAS, 'owns_voting_rights', 4900),
    ])
    expect(candidates.map((c) => [c.personId, c.basis, c.capitalBp, c.votesBp])).toEqual([
      ['p:a', 'votes', 2000, 5100],
      ['p:b', 'votes', 0, 4900],
    ])
  })

  it('falls back on the legal representative, failing anyone above 25 % or once all set aside', () => {
    const spread = [
      link('a', 'p:a', SAS, 'owns_capital', 2000),
      link('lr', 'p:rep', SAS, 'legal_representative', null),
    ]
    expect(
      candidatesOf(SAS, spread).candidates.map((c) => [c.personId, c.basis, c.shareBp]),
    ).toEqual([['p:rep', 'legal_representative', null]])
    const set = candidatesOf(SAS, corbelie(), { setAside: new Set(['p:hugues', 'p:aurelie']) })
    expect(set.candidates.map((c) => c.basis)).toEqual(['capital', 'capital'])
    // Hugues is a candidate already: the fallback adds nobody twice.
    expect(set.candidates.filter((c) => c.personId === 'p:hugues')).toHaveLength(1)
    const other = candidatesOf(SAS, spread, { otherMeans: true })
    expect(other.candidates).toEqual([])
  })

  it('ends on a cycle', () => {
    const { candidates } = candidatesOf(SAS, [
      link('x', 'b', SAS, 'owns_capital', 9000),
      link('y', SAS, 'b', 'owns_capital', 9000),
      link('z', 'p:a', 'b', 'owns_capital', 5000),
    ])
    expect(candidates.map((c) => c.shareBp)).toEqual([4500])
  })
})

describe('closesCycle', () => {
  it('refuses a link from an entity the subject already holds', () => {
    const links = corbelie()
    expect(closesCycle(links, SAS, SC)).toBe(true)
    expect(closesCycle(links, SC, SAS)).toBe(false)
    expect(closesCycle(links, SC, SC)).toBe(true)
  })
})

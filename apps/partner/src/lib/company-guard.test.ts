// PAR-22-societe (#1245): who a company's steps are served to, and when its file still takes the
// adviser's pieces and sending.
import { describe, expect, it } from 'vitest'
import { fileOpen, mayServe, mayServeFromHousehold, neverOpened } from './company-guard'

const client = { type: 'person' as const, adviserFirmId: 'f1', personId: 'p1' }
const company = { type: 'legal_entity' as const, adviserFirmId: 'f1' }
const people = (...ids: string[]) => ({ persons: ids.map((id) => ({ id })) }) as never

describe('the company served under a client', () => {
  it("serves the firm's company whose people include the client", () => {
    expect(mayServe(client, company, people('p2', 'p1'))).toBe(true)
  })

  it("refuses another client's company, another firm's, and people not read", () => {
    expect(mayServe(client, company, people('p2'))).toBe(false)
    expect(mayServe(client, { ...company, adviserFirmId: 'f2' }, people('p1'))).toBe(false)
    expect(mayServe(client, company, null)).toBe(false)
    expect(mayServe({ ...client, personId: null }, company, people('p1'))).toBe(false)
    expect(mayServe(client, { type: 'person', adviserFirmId: 'f1' }, people('p1'))).toBe(false)
  })
})

describe('the company served under itself, from its household (D2 v219 3)', () => {
  const held = { id: 'c1', type: 'legal_entity' as const, adviserFirmId: 'f1', householdId: 'hh1' }
  const back = '/clients/foyers/hh1?signalement=c1'

  it('serves a company of a firm in a household, in update mode, under its own record', () => {
    expect(mayServeFromHousehold({ id: 'c1' }, held, back)).toBe(true)
  })

  it('refuses outside update mode, under another record, without household or firm', () => {
    expect(mayServeFromHousehold({ id: 'c1' }, held, null)).toBe(false)
    expect(mayServeFromHousehold({ id: 'p1' }, held, back)).toBe(false)
    expect(mayServeFromHousehold({ id: 'c1' }, { ...held, householdId: null }, back)).toBe(false)
    expect(mayServeFromHousehold({ id: 'c1' }, { ...held, adviserFirmId: null }, back)).toBe(false)
    expect(mayServeFromHousehold({ id: 'c1' }, { ...held, type: 'person' }, back)).toBe(false)
    expect(mayServeFromHousehold(null, held, back)).toBe(false)
  })
})

describe("the company's file", () => {
  it('takes pieces and its sending while a draft or an item is asked, with the right', () => {
    expect(fileOpen({ canFill: true, status: 'draft' })).toBe(true)
    expect(fileOpen({ canFill: true, status: 'info_requested' })).toBe(true)
    for (const status of ['submitted', 'in_review', 'approved', null]) {
      expect(fileOpen({ canFill: true, status })).toBe(false)
    }
    expect(fileOpen({ canFill: false, status: 'draft' })).toBe(false)
  })

  it('is never opened while no section holds an item', () => {
    const section = (n: number) => ({ items: Array.from({ length: n }, () => ({})) }) as never
    expect(neverOpened({ sections: [section(0), section(0)] })).toBe(true)
    expect(neverOpened({ sections: [section(0), section(1)] })).toBe(false)
  })
})

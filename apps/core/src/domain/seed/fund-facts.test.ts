import { describe, expect, it } from 'vitest'
import { DEMO_KID_SOURCE } from '../documents/demo-kid'
import {
  type FactData,
  fundRows,
  loadFactData,
  loadFundData,
  loadHoldingData,
  loadLiquidationData,
  sectorRows,
} from './funds'

const VCE3 = 'onevest-capital-europe-3'
const data = loadFundData()
const facts = loadFactData()

/** The facts with one change, the file itself untouched. */
const changed = (change: (copy: FactData) => void) => {
  const copy = structuredClone(facts)
  change(copy)
  return copy
}
const vce3 = (copy: FactData) => {
  const f = copy.funds[VCE3]
  if (!f) throw new Error('VCE 3 has no facts')
  return f
}

describe('fund-facts.json', () => {
  it('seeds as written', () => {
    expect(() => fundRows(data, facts)).not.toThrow()
    expect(() => sectorRows(data, facts)).not.toThrow()
  })

  it('keeps every fee of a published fund as published: an example fee is refused', () => {
    const marked = changed((copy) => {
      const management = vce3(copy).fees?.A?.[1]
      if (!management) throw new Error('VCE 3 A has no management fee')
      management.example = true
    })
    expect(() => fundRows(data, marked)).toThrow(/an example fee on a published fund/)
  })

  it('refuses a fund without facts, a fee without its document, a fee of no class', () => {
    expect(() =>
      fundRows(
        data,
        changed((copy) => {
          delete copy.funds[VCE3]
        }),
      ),
    ).toThrow(/has no entry in fund-facts.json/)
    expect(() =>
      fundRows(
        data,
        changed((copy) => {
          vce3(copy).feeDocument = '0'.repeat(64)
        }),
      ),
    ).toThrow(/cite a document the fund lacks/)
    expect(() =>
      fundRows(
        data,
        changed((copy) => {
          const fees = vce3(copy).fees
          if (fees?.A) fees.Z = fees.A
        }),
      ),
    ).toThrow(/name unknown class Z/)
  })

  it('refuses sectors cited on a page their report does not have', () => {
    expect(() =>
      sectorRows(
        data,
        changed((copy) => {
          const first = copy.sectors[0]
          if (first) first.page = 10_000
        }),
      ),
    ).toThrow(/cite page 10000/)
  })

  it('refuses a liquidation citing a report its fund lacks', () => {
    const liquidations = loadLiquidationData()
    const qp2015 = liquidations.funds['qorval-patrimoine-2015']
    if (!qp2015) throw new Error('QP 2015 has no liquidation')
    qp2015.report = 'QP2015/missing.pdf'
    expect(() => fundRows(data, facts, loadHoldingData(), liquidations)).toThrow(
      /the liquidation of qorval-patrimoine-2015 cites a report the fund lacks/,
    )
  })
})

describe('funds.json: a document of one class (#586)', () => {
  it('ties a class’s key information document to that class, and refuses a class it lacks', () => {
    const kids = fundRows(data, facts).documents.filter(
      (d) => d.category === 'kid' && d.shareClassId && d.source !== DEMO_KID_SOURCE,
    )
    expect(kids.map((d) => [d.title, d.language])).toEqual([
      ['Document d’informations clés, part A, version 02/2026', 'fr'],
      ['Document d’informations clés, part A, version 05/2025', 'fr'],
      // The manager's own KID, in English, found on a distributor's page (7 December 2026).
      ['Document d’informations clés, part A1, version 09/2025 (en anglais)', 'en'],
    ])
    const copy = structuredClone(data)
    const kid = copy.funds
      .find((f) => f.code === VCE3)
      ?.documents.find((d) => d.shareClass === 'FR1V63091634')
    if (!kid) throw new Error('VCE 3 A has no key information document')
    kid.shareClass = 'FR0000000000'
    expect(() => fundRows(copy, facts)).toThrow(/names unknown ISIN FR0000000000/)
  })
})

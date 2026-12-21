import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type HoldingData, holdingRows, loadFundData, loadHoldingData } from './funds'

const english = JSON.parse(
  readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'holdings-en.json'),
    'utf8',
  ),
) as Record<string, string>
const funds = loadFundData()
const holdings = loadHoldingData()

describe('holdings.json', () => {
  it('gives every published activity the English kept beside it, and nothing else', () => {
    const french = new Set(holdings.funds.flatMap((f) => f.holdings.map((h) => h.activity)))
    for (const f of holdings.funds) {
      for (const h of f.holdings) {
        expect(h.activity.trim().length > 0, h.name).toBe(true)
        expect(h.activityEn, h.name).toBe(english[h.activity])
      }
    }
    // No translation is kept for a text no report prints.
    expect(Object.keys(english).filter((fr) => !french.has(fr))).toEqual([])
  })

  it('cites, for each fund, its latest periodic report and one date', () => {
    for (const h of holdings.funds) {
      const reports = funds.funds
        .find((f) => f.code === h.code)
        ?.documents.filter((d) => d.kind === 'periodic_report')
      expect(reports?.at(-1)?.file, h.code).toBe(h.report)
      expect(/^\d{4}-\d{2}-\d{2}$/.test(h.asOf), h.code).toBe(true)
    }
  })

  it('holds weights a fund can hold: whole basis points, at most the whole fund', () => {
    for (const f of holdings.funds) {
      for (const h of f.holdings) {
        expect(Number.isInteger(h.weightBp) && h.weightBp >= 0, h.name).toBe(true)
      }
      const total = f.holdings.reduce((n, h) => n + h.weightBp, 0)
      // The reports round each weight to a tenth of a point: a full list may pass 100 % by that.
      expect(total <= 10_000 + 5 * f.holdings.length, f.code).toBe(true)
    }
  })

  it('gives one row per company and date of a fund, on a page of its report', () => {
    const rows = holdingRows(funds, holdings)
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
    expect(rows.length).toBe(holdings.funds.reduce((n, f) => n + f.holdings.length, 0))
    expect(rows.every((r) => r.isCodeName === false && r.activity?.en)).toBe(true)
  })

  it('refuses a line that cites a page its report does not have, or a report the fund lacks', () => {
    const first = holdings.funds[0]
    const line = first?.holdings[0]
    if (!first || !line) throw new Error('holdings.json holds no line')
    const at = (page: number): HoldingData => ({
      ...holdings,
      funds: [{ ...first, holdings: [{ ...line, page }] }],
    })
    expect(() => holdingRows(funds, at(999))).toThrow(/cites page 999/)
    expect(() => holdingRows(funds, at(0))).toThrow(/cites page 0/)
    const report: HoldingData = { ...holdings, funds: [{ ...first, report: 'f'.repeat(64) }] }
    expect(() => holdingRows(funds, report)).toThrow(/cite a report the fund lacks/)
  })
})

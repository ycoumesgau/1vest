import { describe, expect, it } from 'vitest'
import type { Block, TableCell } from './pdf'
import {
  type PortfolioStatementFacts,
  portfolioStatementDocument,
  type StatementLine,
  statementTitle,
} from './portfolio-statement'

const line = (over: Partial<StatementLine> = {}): StatementLine => ({
  fund: '1vest Capital Europe 3',
  classCode: 'A',
  isin: 'FR1V63091634',
  unitsScaled: 331_000,
  unitDecimals: 3,
  nav: { date: '2026-06-30', value: '158.26', example: false },
  value: 5_238_406,
  paid: 5_152_134,
  distributed: 0,
  ...over,
})
const facts = (lines: StatementLine[], over: Partial<PortfolioStatementFacts> = {}) =>
  ({
    locale: 'fr',
    asOf: '2026-06-30',
    issuedOn: '2026-07-03',
    holder: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
    address: null,
    managers: ['1vest Asset Management'],
    adviser: { firm: 'Hélianthe Patrimoine', name: 'Julien Abadie' },
    lines,
    reportsOn: null,
    ...over,
  }) satisfies PortfolioStatementFacts
const table = (blocks: Block[]) =>
  (blocks.find((b) => b.kind === 'table') as { rows: TableCell[][] }).rows
const texts = (row: TableCell[] | undefined) => (row ?? []).map((c) => c.text.replace(/\s/g, ' '))
const said = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.kind === 'text' ? b.runs.map((r) => r.text) : [])).join(' ')

describe('the portfolio statement’s page (D1 suite v11 `DocReleve`)', () => {
  it('names a fund’s class only when it has several, with its ISIN and the date of its unit value', () => {
    const rows = table(
      portfolioStatementDocument(
        facts([line(), line({ fund: 'Qorval Patrimoine 2020', classCode: null })]),
      ).blocks,
    )
    expect(texts(rows[0])[0]).toBe('1vest Capital Europe 3, part A')
    expect(rows[0]?.[0]?.note).toBe('FR1V63091634')
    expect(rows[0]?.[2]?.note).toBe('au 30/06/2026')
    expect(texts(rows[1])[0]).toBe('Qorval Patrimoine 2020')
  })

  it('totals the valued lines, and says so when a fund has no published value', () => {
    const doc = portfolioStatementDocument(
      facts([
        line({ distributed: 555_000 }),
        line({ fund: 'Autre fonds', nav: null, value: null, paid: 1_000_000 }),
      ]),
    )
    const rows = table(doc.blocks)
    expect(texts(rows[1]).slice(2, 4)).toEqual(['', ''])
    expect(texts(rows.at(-1))).toEqual([
      'Total, hors fonds sans valeur publiée',
      '',
      '',
      '52 384,06 €',
      '51 521,34 €',
      '5 550,00 €',
    ])
    const whole = table(portfolioStatementDocument(facts([line()])).blocks)
    expect(texts(whole.at(-1))).toEqual(['Total', '', '', '52 384,06 €', '51 521,34 €', '—'])
  })

  it('dates the distributions by the reports they come from, only when there are some', () => {
    expect(said(portfolioStatementDocument(facts([line()])).blocks)).not.toMatch(/rapports/)
    expect(
      said(portfolioStatementDocument(facts([line()], { reportsOn: '2026-06-30' })).blocks),
    ).toMatch(/selon les rapports du 30\/06\/2026/)
  })

  it('is issued by the registrar for the management company, in English for an English reader', () => {
    const doc = portfolioStatementDocument(facts([line()], { locale: 'en' }))
    expect(doc.issuer?.on).toBe('For 1vest Asset Management, management company of your funds')
    expect(doc.header.first).toBe('Issued on 03/07/2026')
    expect(texts(table(doc.blocks)[0])[0]).toBe('1vest Capital Europe 3, class A')
    expect(statementTitle('2026-09-30', 'fr')).toBe('Relevé de portefeuille au 30/09/2026')
  })

  it('says a unit value was entered for the demonstration only when a line’s was', () => {
    const published = portfolioStatementDocument(facts([line()])).footer.join(' ')
    const entered = portfolioStatementDocument(
      facts([line({ nav: { date: '2026-06-30', value: '158.26', example: true } })]),
    ).footer.join(' ')
    expect(published.includes('celles publiées par les fonds')).toBe(true)
    expect(published.includes('marquées')).toBe(false)
    expect(entered.includes('marquées')).toBe(true)
    expect(published.includes('cliente')).toBe(false)
  })
})

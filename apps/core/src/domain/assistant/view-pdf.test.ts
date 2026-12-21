import { describe, expect, it } from 'vitest'
import { type Block, renderPdf } from '../documents/pdf'
import { asTable, bounded, MAX_ITEMS, type ResolvedComponent, type ResolvedView } from './view'
import { figure, viewDocument, viewFileName } from './view-pdf'

const source = (tool: string) => ({ tool, input: {}, dataset: 'x' })
const c = (
  type: ResolvedComponent['type'],
  tool: string,
  data: ResolvedComponent['data'],
): ResolvedComponent => ({ type, title: `Bloc ${type}`, source: source(tool), data })

/** One component of each type of the closed list, as `resolveView` fills them. */
const view: ResolvedView = {
  title: 'Votre portefeuille à la loupe',
  components: [
    c('key_figures', 'get_portfolio', {
      kind: 'figures',
      items: [{ label: 'value', value: 1234567, unit: 'EUR', date: '2026-11-13' }],
    }),
    c('bar_chart', 'get_portfolio', {
      kind: 'series',
      unit: 'EUR',
      items: [
        { label: 'VCE 3', value: 400000 },
        { label: 'QFC', value: 250000 },
      ],
    }),
    c('stacked_bars', 'get_portfolio', {
      kind: 'stack',
      unit: 'EUR',
      categories: ['2025', '2026'],
      series: [
        { label: 'Appelé', values: [10, 20] },
        { label: 'Restant', values: [5, 2] },
      ],
    }),
    c('donut', 'get_look_through', {
      kind: 'series',
      unit: 'percent',
      items: [
        { label: 'Santé', value: 40 },
        { label: 'Logiciel', value: 60 },
      ],
      asOf: '2026-06-30',
      estimate: true,
    }),
    c('treemap', 'get_look_through', {
      kind: 'series',
      unit: 'EUR',
      items: [
        { label: 'France', value: 10 },
        { label: 'Allemagne', value: 30 },
      ],
    }),
    c('line_chart', 'get_nav_history', {
      kind: 'line',
      unit: 'EUR',
      label: 'VL',
      points: [
        { date: '2024-12-31', value: 100 },
        { date: '2025-12-31', value: 112.5 },
      ],
    }),
    c('data_table', 'get_positions', {
      kind: 'table',
      columns: ['fund', 'units', 'value_eur', 'made_up'],
      rows: [
        ['VCE 3', 126.023, 20000, null],
        ['QFC', 10, 5000.5, '2026-11-13'],
      ],
      sum: ['value_eur'],
    }),
    c('data_table', 'get_portfolio', {
      kind: 'series',
      unit: 'EUR',
      items: [{ label: 'VCE 3', value: 20000 }],
    }),
    c('timeline', 'get_operations', {
      kind: 'events',
      items: [
        { date: '2025-03-01', kind: 'capital_call', label: 'Appel', amount: 1000 },
        { date: '2025-09-01', kind: 'distribution', label: 'Distribution', amount: 300 },
        { date: '2026-01-01', kind: 'other', label: 'Frais', amount: null },
      ],
    }),
    c('fund_card', 'get_fund', {
      kind: 'funds',
      items: [
        {
          id: 'f',
          code: 'onevest-capital-europe-3',
          name: '1vest Capital Europe 3',
          shortName: 'VCE 3',
          shareClass: 'A',
          strategy: 'Capital-développement et transmission, Europe',
          nav: { value: 158.7, date: '2026-11-13' },
        },
        { id: 'g', code: 'VFC3', name: '1vest Founders Club 3' },
      ],
    }),
    c('document_card', 'search_fund_documents', {
      kind: 'documents',
      items: [{ id: 'd', title: 'Rapport annuel', date: '2026-06-30', page: 12 }],
    }),
  ],
}

const facts = {
  view,
  question: 'Mon portefeuille par fonds ?',
  readAt: new Date('2026-12-01T16:42:00Z'),
  person: 'Florent Daguerre',
}

const textsOf = (blocks: Block[]) => JSON.stringify(blocks)

describe('the PDF of a generated view (#447, D0 v104)', () => {
  it('prints every component with its title, its unit and its sources, never a code name', async () => {
    const doc = viewDocument({ ...facts, locale: 'fr', audience: 'investor' })
    const sources = doc.blocks.filter(
      (b) => b.kind === 'note' && 'text' in b && b.text.startsWith('Sources : '),
    )
    expect(sources.length).toBe(view.components.length)
    const all = textsOf(doc.blocks)
    // Read at that moment, Paris time; the question asked.
    expect(all.includes('Chiffres lus le 01/12/2026 à 17:42.')).toBe(true)
    expect(all.includes('Question posée : « Mon portefeuille par fonds ? »')).toBe(true)
    // Code names said in words; one the catalogue does not know stays as given.
    expect(all.includes('Valeur du portefeuille')).toBe(true)
    expect(all.includes('Valeur (€)')).toBe(true)
    expect(all.includes('made_up')).toBe(true)
    expect(all.includes('get_look_through')).toBe(false)
    expect(all.includes('rapports des fonds, appliqués au portefeuille au 30/06/2026')).toBe(true)
    expect(all.includes('Estimation par transparence.')).toBe(true)
    // The timeline by year: calls and distributions, nothing else.
    const tables = doc.blocks.filter((b) => b.kind === 'table') as Extract<
      Block,
      { kind: 'table' }
    >[]
    const timeline = tables.find((b) => b.columns[0]?.label === 'Année')
    expect(timeline?.rows.map((r) => r.map((x) => x.text))).toEqual([
      ['2025', '1\u202f000\u00a0€', '300\u00a0€'],
    ])
    // A table: a total of the columns the tool says add up; a series as a table: shares, total.
    const positions = tables.find((b) => b.columns[0]?.label === 'Fonds')
    expect(positions?.rows.at(-1)?.map((x) => x.text)).toEqual(['Total', '', '25\u202f000,5', ''])
    const series = tables.filter((b) => b.columns[2]?.label === 'Part').at(-1)
    expect(series?.rows.at(-1)?.map((x) => x.text)).toEqual([
      'Total',
      '20\u202f000\u00a0€',
      '100\u00a0%',
    ])
    // The curve: its first and last unit values to the cent, and rule R2 beneath.
    expect(all.includes('112,50\u00a0€')).toBe(true)
    expect(
      all.includes('Les performances passées ne préjugent pas des performances futures.'),
    ).toBe(true)
    // No button, no link: the cards say where to find the documents.
    expect(all.includes('Dans votre espace : Fonds, puis VCE 3')).toBe(true)
    expect(all.includes('puis onevest-capital-europe-3')).toBe(false)
    // The fund card as D0 v104 draws it: name and class, strategy, NAV and its date.
    expect(all.includes('1vest Capital Europe 3, part A')).toBe(true)
    expect(all.includes('Stratégie : Capital-développement et transmission, Europe')).toBe(true)
    expect(all.includes('Valeur liquidative : 158,70\u00a0€ au 13/11/2026')).toBe(true)
    // A fund with no published NAV or strategy: those lines are left out, never invented.
    expect(all.includes('"1vest Founders Club 3"')).toBe(true)
    expect(doc.footer[0]?.includes('ne constitue pas un conseil en investissement')).toBe(true)
    const { pages, bytes } = await renderPdf(doc)
    expect(pages >= 1 && Buffer.from(bytes.slice(0, 5)).toString() === '%PDF-').toBe(true)
  })

  it('totals only what the tool says adds up, and nothing of a cut dataset', () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => [`Op ${i}`, 'capital_call', 100] as (string | number)[])
    const tableOf = (data: ResolvedComponent['data']) => {
      const doc = viewDocument({
        ...facts,
        view: { title: 'T', components: [c('data_table', 'get_operations', data)] },
        locale: 'fr',
        audience: 'partner',
      })
      const table = doc.blocks.find((b) => b.kind === 'table') as Extract<Block, { kind: 'table' }>
      return { table, all: textsOf(doc.blocks) }
    }
    const columns = ['label', 'type', 'amount_eur']
    // Calls and distributions together: the tool sums nothing, so no total is printed.
    const mixed = tableOf({ kind: 'table', columns, rows: rows(3) })
    expect(mixed.table.rows.some((r) => r[0]?.text === 'Total')).toBe(false)
    const summed = tableOf({ kind: 'table', columns, rows: rows(3), sum: ['amount_eur'] })
    expect(summed.table.rows.at(-1)?.[0]?.text).toBe('Total')
    // Cut at MAX_ITEMS: no total, and the page says why.
    const cut = tableOf({ kind: 'table', columns, rows: rows(40), sum: ['amount_eur'], cut: true })
    expect(cut.table.rows.some((r) => r[0]?.text === 'Total')).toBe(false)
    expect(cut.all.includes('Seules les 40 premières lignes sont reprises')).toBe(true)
    expect(summed.all.includes('Seules les')).toBe(false)
    // A series that does not add up (multiples) or was cut: no share, no total.
    for (const series of [
      { kind: 'series', unit: 'multiple', items: [{ label: 'A', value: 1.5 }] },
      { kind: 'series', unit: 'EUR', items: [{ label: 'A', value: 10 }], cut: true },
    ] as ResolvedComponent['data'][]) {
      for (const type of ['donut', 'treemap', 'data_table'] as const) {
        const doc = viewDocument({
          ...facts,
          view: { title: 'T', components: [c(type, 'get_portfolio', series)] },
          locale: 'fr',
          audience: 'investor',
        })
        const all = textsOf(doc.blocks)
        expect(all.includes('"Part"') || all.includes('"Total"'), type).toBe(false)
      }
    }
  })

  it('marks a dataset cut to MAX_ITEMS, and keeps the mark as a table', () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `${i}`, value: i }))
    const whole = bounded({ kind: 'series', unit: 'EUR', items: items(MAX_ITEMS) })
    expect(whole.cut).toBe(undefined)
    const cut = bounded({ kind: 'series', unit: 'EUR', items: items(MAX_ITEMS + 1) })
    expect(cut.kind === 'series' && cut.items.length === MAX_ITEMS && cut.cut === true).toBe(true)
    const table = asTable(cut)
    expect(table.kind === 'table' && table.cut === true && table.sum?.[0] === 'value_eur').toBe(
      true,
    )
    const multiples = asTable({ kind: 'series', unit: 'multiple', items: items(2) })
    expect(multiples.kind === 'table' && multiples.sum === undefined).toBe(true)
  })

  it('speaks English when asked, and the back office gets its internal notice', () => {
    const en = viewDocument({ ...facts, locale: 'en', audience: 'backoffice' })
    const all = textsOf(en.blocks)
    expect(all.includes('Figures read on 01/12/2026 at 17:42.')).toBe(true)
    expect(all.includes('1vest Capital Europe 3, class A')).toBe(true)
    expect(all.includes('Net asset value: ')).toBe(true)
    expect(en.header.first).toBe(
      'View generated by the assistant (AI)\nBack office\nFlorent Daguerre',
    )
    expect(en.footer[0]?.includes('Internal use.')).toBe(true)
  })

  it('names the file after the title and the day it was read, in Paris', () => {
    expect(viewFileName('Répartition « sectorielle » : 2026 ?', facts.readAt, 'fr')).toBe(
      'onevest-vue-repartition-sectorielle-2026-2026-12-01.pdf',
    )
    // 23:30 UTC on 30 November is 1 December in Paris.
    expect(viewFileName('Vue', new Date('2026-11-30T23:30:00Z'), 'en')).toBe(
      'onevest-view-vue-2026-12-01.pdf',
    )
  })

  it('writes figures in their unit and the language’s way', () => {
    expect(figure(12.345, 'percent', 'fr')).toBe('12,3\u00a0%')
    expect(figure(12.345, 'percent', 'en')).toBe('12.3%')
    expect(figure(1.5, 'multiple', 'en')).toBe('1.5x')
  })
})

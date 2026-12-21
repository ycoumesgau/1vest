import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import type { Audience } from '../auth/signIn'
import type { Block, PageDocument, TableCell } from '../documents/pdf'
import { intlLocale, isoDay } from '../suitability/statement'
import {
  additive,
  type Dataset,
  MAX_ITEMS,
  type ResolvedComponent,
  type ResolvedView,
  type Unit,
} from './view'

/**
 * « Exporter en PDF » of a generated view (#447, D0 v104 `ViewPdf`): the view filled at one
 * moment, said with that moment. Each component prints as the design says: bars, stacked bars
 * and the line as charts with their values written, the donut as a ring beside the table of its
 * parts, the treemap and the timeline as tables; key figures, tables and cards keep their form,
 * with no button and no link to a screen. Each block names its sources.
 */

export type ViewPdfFacts = {
  view: ResolvedView
  question: string | null
  /** When its figures were read: the document says that moment, not after. */
  readAt: Date
  locale: Locale
  audience: Audience
  /** Who exported it; at the back office, with the role (« Sarah Benali, middle office »). */
  person: string
}

const PARIS = 'Europe/Paris'
const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

/** A key's text, or null when the catalogue has none (a code name it does not know). */
const known = (key: string, l: Locale): string | null => {
  const v = text(key as MessageKey, l)
  return v === key ? null : v
}

/** A figure as the language writes it, in its unit; `precise`, a unit value's cents. */
export function figure(value: number, unit: Unit, l: Locale, precise = false): string {
  const n = (digits: number) =>
    new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: digits }).format(value)
  switch (unit) {
    case 'EUR':
      return new Intl.NumberFormat(intlLocale(l), {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: precise ? 2 : 0,
        maximumFractionDigits: precise ? 2 : 0,
      }).format(value)
    case 'percent':
      return l === 'fr' ? `${n(1)} %` : `${n(1)}%`
    case 'units':
      return n(3)
    case 'count':
      return n(0)
    case 'multiple':
      return `${n(2)}x`
  }
}

/** A table's cell: a number as the language writes it, with its decimals; a date as a day. */
const tableCell = (v: string | number | null, l: Locale): TableCell => ({
  text:
    v === null
      ? ''
      : typeof v === 'number'
        ? new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: 3 }).format(v)
        : /^\d{4}-\d{2}-\d{2}/.test(v)
          ? isoDay(v)
          : v,
})

/** « Code : X » in French, "Code: X" in English. */
const labelled = (label: string, value: string, l: Locale) =>
  l === 'fr' ? `${label} : ${value}` : `${label}: ${value}`

/**
 * Label, value and share of a series, by value descending, and its total: only where the figures
 * add up and every line is here (a cut series' total would speak for lines it does not hold).
 */
function sharesTable(
  items: { label: string; value: number }[],
  unit: Unit,
  cut: boolean,
  l: Locale,
): Block {
  const sorted = [...items].sort((a, b) => b.value - a.value)
  if (cut || !additive(unit)) {
    return {
      kind: 'table',
      columns: [
        { label: text('view.column.label', l), width: 446 },
        { label: text('view.column.value', l), width: 220, align: 'right' },
      ],
      rows: sorted.map((i) => [{ text: i.label }, { text: figure(i.value, unit, l) }]),
    }
  }
  const total = items.reduce((a, i) => a + Math.max(0, i.value), 0)
  const share = (v: number) => figure(total ? (Math.max(0, v) / total) * 100 : 0, 'percent', l)
  return {
    kind: 'table',
    columns: [
      { label: text('view.column.label', l), width: 386 },
      { label: text('view.column.value', l), width: 160, align: 'right' },
      { label: text('view.pdf.share', l), width: 120, align: 'right' },
    ],
    rows: [
      ...sorted.map((i) => [
        { text: i.label },
        { text: figure(i.value, unit, l) },
        { text: share(i.value) },
      ]),
      [
        { text: text('view.pdf.total', l), bold: true },
        { text: figure(total, unit, l), bold: true },
        { text: share(total), bold: true },
      ],
    ],
  }
}

/**
 * Columns that share the 666 px page, numbers aligned right, and a total of the columns the tool
 * says add up (`sum`), unless the table was cut.
 */
function tableBlock(d: Extract<Dataset, { kind: 'table' }>, l: Locale): Block {
  const { columns, rows } = d
  const summed = new Set(d.cut ? [] : (d.sum ?? []))
  const width = Math.floor(666 / Math.max(1, columns.length))
  const numeric = columns.map((_, i) => rows.some((r) => typeof r[i] === 'number'))
  return {
    kind: 'table',
    columns: columns.map((c, i) => ({
      label: known(`view.column.${c}`, l) ?? c,
      width,
      align: numeric[i] ? ('right' as const) : ('left' as const),
    })),
    rows: [
      ...rows.map((r) => r.map((v) => tableCell(v, l))),
      ...(rows.length > 1 && columns.some((c) => summed.has(c))
        ? [
            columns.map((c, i) => ({
              text:
                i === 0
                  ? text('view.pdf.total', l)
                  : summed.has(c)
                    ? tableCell(
                        rows.reduce(
                          (a, r) => a + (typeof r[i] === 'number' ? (r[i] as number) : 0),
                          0,
                        ),
                        l,
                      ).text
                    : '',
              bold: true,
            })),
          ]
        : []),
    ],
  }
}

/** What a component's dataset is « at »: a report's or a NAV's date. */
const asOf = (d: Dataset): string | null =>
  d.kind === 'series'
    ? (d.asOf ?? null)
    : d.kind === 'figures'
      ? (d.items.find((i) => i.date)?.date ?? null)
      : d.kind === 'line'
        ? (d.points.at(-1)?.date ?? null)
        : null

function sourcesOf(c: ResolvedComponent, l: Locale): string {
  const source = known(`view.source.${c.source.tool}`, l) ?? c.source.tool
  const at = asOf(c.data)
  const said = at ? fill(text('view.pdf.as_of', l), { source, date: isoDay(at) }) : source
  return fill(text('view.pdf.sources', l), { sources: said })
}

const unitLine = (d: Dataset, l: Locale): string | null => {
  const unit = 'unit' in d ? d.unit : null
  const parts = [
    unit ? text(`view.pdf.unit.${unit}` as MessageKey, l) : null,
    d.kind === 'series' && d.estimate ? text('view.pdf.estimate', l) : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' ') : null
}

/** The blocks of one component, its title first and its sources last. */
function componentBlocks(c: ResolvedComponent, l: Locale): Block[] {
  const d = c.data
  const head: Block[] = []
  if (c.title) head.push({ kind: 'subheading', text: c.title, keepWithNext: true })
  const sub = unitLine(d, l)
  if (sub) head.push({ kind: 'note', text: sub, keepWithNext: true })
  const body: Block[] = []
  switch (c.type) {
    case 'key_figures':
      if (d.kind === 'figures') {
        body.push({
          kind: 'figures',
          items: d.items.map((i) => ({
            label: known(`view.figure.${i.label}`, l) ?? i.label,
            value: figure(i.value, i.unit, l),
            note: i.date ? isoDay(i.date) : null,
          })),
        })
      }
      break
    case 'bar_chart':
      if (d.kind === 'series') {
        body.push({
          kind: 'bars',
          items: d.items.map((i) => ({
            label: i.label,
            value: i.value,
            text: figure(i.value, d.unit, l),
          })),
        })
      }
      break
    case 'stacked_bars':
      if (d.kind === 'stack') {
        body.push({
          kind: 'stack',
          legend: d.series.map((s) => s.label),
          items: d.categories.map((label, k) => {
            const values = d.series.map((s) => s.values[k] ?? 0)
            return { label, values, texts: values.slice(0, 2).map((v) => figure(v, d.unit, l)) }
          }),
        })
      }
      break
    case 'donut':
      // Cut or not additive, a ring's shares would lie: printed as the table of its lines.
      if (d.kind === 'series' && (d.cut || !additive(d.unit))) {
        body.push(sharesTable(d.items, d.unit, true, l))
      } else if (d.kind === 'series') {
        const total = d.items.reduce((a, i) => a + Math.max(0, i.value), 0) || 1
        body.push({
          kind: 'ring',
          columns: [
            text('view.column.label', l),
            text('view.column.value', l),
            text('view.pdf.share', l),
          ],
          parts: d.items.map((i) => ({
            label: i.label,
            value: i.value,
            text: figure(i.value, d.unit, l),
            share: figure((Math.max(0, i.value) / total) * 100, 'percent', l),
          })),
          total: { label: text('view.pdf.total', l), text: figure(total, d.unit, l) },
        })
      }
      break
    case 'treemap':
      // Printed as a table, by share descending: narrow boxes do not read on paper.
      if (d.kind === 'series') body.push(sharesTable(d.items, d.unit, d.cut === true, l))
      break
    case 'line_chart':
      if (d.kind === 'line' && d.points.length > 0) {
        const values = d.points.map((p) => p.value)
        const lo = Math.min(...values)
        const hi = Math.max(...values)
        const guides = [lo, (lo + hi) / 2, hi].map((v) => ({
          value: v,
          text: figure(v, d.unit, l),
        }))
        const first = d.points[0] as { date: string; value: number }
        const last = d.points[d.points.length - 1] as { date: string; value: number }
        body.push({
          kind: 'curve',
          points: d.points.map((p) => ({ x: p.date.slice(0, 4), value: p.value })),
          guides,
          first: figure(first.value, d.unit, l, true),
          last: figure(last.value, d.unit, l, true),
        })
        body.push({ kind: 'note', text: text('view.pdf.past', l) })
      }
      break
    case 'data_table':
      if (d.kind === 'table') body.push(tableBlock(d, l))
      if (d.kind === 'series') body.push(sharesTable(d.items, d.unit, d.cut === true, l))
      if (d.kind === 'figures') {
        body.push({
          kind: 'table',
          columns: [
            { label: text('view.column.label', l), width: 446 },
            { label: text('view.column.value', l), width: 220, align: 'right' },
          ],
          rows: d.items.map((i) => [
            { text: known(`view.figure.${i.label}`, l) ?? i.label },
            { text: figure(i.value, i.unit, l) },
          ]),
        })
      }
      break
    case 'timeline':
      if (d.kind === 'events') {
        // By year: calls and distributions (ViewPdf prints a timeline as a table).
        const years = new Map<string, { calls: number; distributions: number }>()
        for (const e of d.items) {
          if (e.kind !== 'capital_call' && e.kind !== 'distribution') continue
          const y = years.get(e.date.slice(0, 4)) ?? { calls: 0, distributions: 0 }
          if (e.kind === 'capital_call') y.calls += e.amount ?? 0
          else y.distributions += e.amount ?? 0
          years.set(e.date.slice(0, 4), y)
        }
        const eur = (v: number) => (v === 0 ? '0' : figure(v, 'EUR', l))
        body.push({
          kind: 'table',
          columns: [
            { label: text('view.pdf.year', l), width: 222 },
            { label: text('view.pdf.calls', l), width: 222, align: 'right' },
            { label: text('view.pdf.distributions', l), width: 222, align: 'right' },
          ],
          rows: [...years]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([year, y]) => [
              { text: year },
              { text: eur(y.calls) },
              { text: eur(y.distributions) },
            ]),
        })
      }
      break
    case 'fund_card':
      // Name and class, strategy, NAV and its date, where the documents are: no image, no button.
      if (d.kind === 'funds') {
        for (const f of d.items) {
          const name = f.shareClass
            ? fill(text('view.pdf.fund.class', l), { name: f.name, class: f.shareClass })
            : f.name
          const facts = [
            f.strategy ? labelled(text('view.pdf.fund.strategy', l), f.strategy, l) : null,
            f.nav
              ? labelled(
                  text('view.pdf.fund.nav', l),
                  fill(text('view.pdf.fund.nav.text', l), {
                    value: figure(f.nav.value, 'EUR', l, true),
                    date: isoDay(f.nav.date),
                  }),
                  l,
                )
              : null,
            labelled(
              text('view.pdf.fund.where', l),
              fill(text('view.pdf.fund.where.text', l), { code: f.shortName ?? f.name }),
              l,
            ),
          ].filter((x): x is string => x !== null)
          body.push({
            kind: 'box',
            paragraphs: [[{ text: name, bold: true }], ...facts.map((x) => [{ text: x }])],
          })
        }
      }
      break
    case 'document_card':
      if (d.kind === 'documents') {
        for (const doc of d.items) {
          const details = [
            doc.date ? fill(text('view.pdf.document.date', l), { date: isoDay(doc.date) }) : null,
            doc.page ? fill(text('view.pdf.document.page', l), { page: doc.page }) : null,
            text('view.pdf.document.where', l),
          ].filter(Boolean)
          body.push({
            kind: 'box',
            paragraphs: [[{ text: doc.title, bold: true }], [{ text: details.join(' · ') }]],
          })
        }
      }
      break
  }
  // Every block of the component kept together, but a long table, which splits between rows.
  for (const b of body.slice(0, -1)) b.keepWithNext = true
  const last = body.at(-1)
  if (last && last.kind !== 'table') last.keepWithNext = true
  const cut: Block[] = d.cut
    ? [{ kind: 'note', text: fill(text('view.pdf.cut', l), { count: MAX_ITEMS }) }]
    : []
  return [...head, ...body, ...cut, { kind: 'note', text: sourcesOf(c, l) }]
}

const parisParts = (at: Date, l: Locale) => ({
  date: new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(at),
  time: new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at),
})

/** The document of a view, read at `readAt`, in the interface's language. */
export function viewDocument(f: ViewPdfFacts): PageDocument {
  const l = f.locale
  const { date, time } = parisParts(f.readAt, l)
  const header = [
    text('view.pdf.generated', l),
    text(`view.pdf.space.${f.audience}` as MessageKey, l),
    f.person,
  ].join('\n')
  const blocks: Block[] = [
    { kind: 'mark', keepWithNext: true },
    { kind: 'title', text: f.view.title, keepWithNext: true },
    { kind: 'note', text: fill(text('view.pdf.read', l), { date, time }), keepWithNext: true },
  ]
  if (f.question) {
    blocks.push({
      kind: 'note',
      text: fill(text('view.pdf.question', l), { question: f.question }),
    })
  }
  for (const c of f.view.components) blocks.push(...componentBlocks(c, l))
  return {
    title: f.view.title,
    language: l,
    at: f.readAt,
    header: { first: header, next: header },
    footer: [
      text(f.audience === 'backoffice' ? 'view.pdf.ai.backoffice' : 'view.pdf.ai', l),
      text('view.pdf.demo', l),
    ],
    pageLabel: (n, total) => fill(text('view.pdf.page', l), { n, total }),
    blocks,
  }
}

/** `onevest-vue-<titre>-<AAAA-MM-JJ>.pdf`: lowercase, no accents, hyphens, 60 characters. */
export function viewFileName(title: string, readAt: Date, l: Locale): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: PARIS }).format(readAt)
  return `${text('view.pdf.file', l)}-${slug || (l === 'fr' ? 'vue' : 'view')}-${day}.pdf`
}

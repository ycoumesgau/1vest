'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  Badge,
  ChartDonut,
  ChartLine,
  DataTable,
  formatNumber,
  PerformanceFigure,
  type PerfRate,
  type PerfTerm,
  SegmentedControl,
  type Slice,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useState } from 'react'
import { saveSetting } from '@/app/(espace)/profil/securite/actions'
import { useLexicon } from './lexicon'

export type Figures = {
  value: number
  paid: number
  distributed: number
  gain: number
  dpi: number
  rvpi: number
  multiple: number
  rate: PerfRate
}

export type Perf = {
  title: string
  navDate: string
  /** « Vue détaillée », the account's choice (INV-103 « Portefeuille »; foundations 4.4). */
  detailed: boolean
  /** No switch, the view kept only: a position's page, as D1 `Position` draws it. */
  single?: boolean
  figures: Figures
  /** The simple view's « Distributions et rachats reçus » once a redemption is paid (D1 v272). */
  labels?: { distributed?: string }
  /** A figure's lines, each its own: « dont … de rachats », « distributions selon les rapports … ». */
  subs: Partial<Record<'value' | 'paid' | 'distributed' | 'gain', string | string[]>>
  notes: {
    nav?: string
    /** « Les rachats versés comptent… », by view (D1 v272-v273). */
    received?: Partial<Record<'simple' | 'detailed', string>>
    todate?: string
  }
}

/**
 * The lexicon's entry behind each marked figure: the TVPI is the multiple (`glossary`, its alias).
 * « Multiple » shows the lexicon's definition; DPI, RVPI and TVPI the help D1
 * `PortefeuilleDetail` draws, with the example of the foundations (investor PRD 9.3).
 */
type Acronym = Exclude<PerfTerm, 'multiple'>
const PERF_TERMS: Record<PerfTerm, string> = {
  multiple: 'multiple',
  dpi: 'dpi',
  rvpi: 'rvpi',
  tvpi: 'multiple',
}

/**
 * The figures of a portfolio or a position (D1 `Portefeuille`, `Position`). The portfolio's
 * « Vue simple » or « Vue détaillée » (foundations 4.4, D1 `PortefeuilleDetail`) opens as the
 * account keeps it and is kept there when she switches (INV-103 « Portefeuille »); a position
 * opens in the view kept, with no switch. The terms are marked when the lexicon has them, plain
 * when it has none.
 */
export function Figures({ perf, locale }: { perf: Perf; locale: Locale }) {
  const lexicon = useLexicon()
  const [view, setView] = useState<'simple' | 'detailed'>(perf.detailed ? 'detailed' : 'simple')
  const choose = (next: string) => {
    if (next !== 'simple' && next !== 'detailed') return
    setView(next)
    // The view changes at once; the account keeps it for the next page.
    void saveSetting({ detailedPortfolio: next === 'detailed' }).catch(() => undefined)
  }
  const definitions = Object.fromEntries(
    Object.entries(PERF_TERMS).map(([term, slug]) => {
      const entry = lexicon?.entry(slug)
      if (!entry) return [term, undefined]
      return [term, term === 'multiple' ? entry.short : t(`ui.perf.def.${term as Acronym}`, locale)]
    }),
  ) as Partial<Record<PerfTerm, string>>
  return (
    <PerformanceFigure
      definitions={definitions}
      onLexicon={(term) => lexicon?.open(PERF_TERMS[term])}
      title={perf.title}
      level={2}
      columns={3}
      view={view}
      views={perf.single ? [view] : ['simple', 'detailed']}
      onView={choose}
      navDate={perf.navDate}
      figures={perf.figures}
      labels={perf.labels}
      subs={perf.subs}
      notes={perf.notes}
      locale={locale}
    />
  )
}

/** « + 966,81 € » in green, « − 668,36 € » in red, the sign always written, never colour alone. */
export function Signed({ value, text }: { value: number; text: string }) {
  if (value === 0) return text
  return (
    <span className={value > 0 ? 'iv-amount iv-amount--pos' : 'iv-amount iv-amount--neg'}>
      {`${value > 0 ? '+' : '−'}${text}`}
    </span>
  )
}

export type Row = {
  id: string
  /** Its detail opens from the line: his own positions only (a company's is not drawn). */
  linked?: boolean
  name: string
  kind: string
  status: { label: string; tone?: 'success' | 'warning' }
  units: string
  nav: string
  navAt: string
  value: string
  gain: number
  gainText: string
}

type Point = { date: string; value: number; paid: number }

type Texts = {
  split: string
  splitNote: string
  byFund: string
  byType: string
  headFund: string
  headType: string
  headValue: string
  centerFunds: string
  centerTypes: string
  asOf: string
  line: string
  lineNote: string
  lineValue: string
  linePaid: string
  /** Read by screen readers: the latest value against the amount paid in. */
  lineSummary: string
  /** « {{n}} k€ ». */
  k: string
  period: string
  periods: { y1: string; y3: string; all: string }
  positions: string
  positionsNote: string
  cols: { fund: string; status: string; units: string; nav: string; value: string; gain: string }
}

/**
 * INV-20's body (D1 `Portefeuille`): the figures, the allocation by fund or by type of fund, the
 * value of the portfolio against what was paid in, the positions. Every amount comes computed
 * from `core`; here they are only drawn.
 */
export function Portfolio({
  perf,
  byFund,
  byType,
  center,
  history,
  rows,
  texts,
  locale,
}: {
  perf: Perf
  byFund: Slice[]
  byType: Slice[]
  center: string
  history: Point[]
  rows: Row[]
  texts: Texts
  locale: Locale
}) {
  const [split, setSplit] = useState<'fund' | 'type'>('fund')
  const [period, setPeriod] = useState<'y1' | 'y3' | 'all'>('y3')
  const slices = split === 'fund' ? byFund : byType
  const last = history.at(-1)
  const since = (() => {
    if (!last || period === 'all') return history
    const from = new Date(last.date)
    from.setFullYear(from.getFullYear() - (period === 'y1' ? 1 : 3))
    const kept = history.filter((p) => new Date(p.date) >= from)
    return kept.length >= 2 ? kept : history
  })()
  const k = (euros: number) => texts.k.replace('{{n}}', formatNumber(euros / 1000, locale, 1))

  return (
    <>
      <Figures perf={perf} locale={locale} />

      <section className="inv-pf-charts">
        <ChartDonut
          id="cap-rep"
          decimals={1}
          table={false}
          title={texts.split}
          note={texts.splitNote}
          control={
            <SegmentedControl
              label={texts.split}
              options={[
                { value: 'fund', label: texts.byFund },
                { value: 'type', label: texts.byType },
              ]}
              value={split}
              onChange={setSplit}
            />
          }
          slices={slices}
          center={{
            value: center,
            sub: (split === 'fund' ? texts.centerFunds : texts.centerTypes).replace(
              '{{n}}',
              String(slices.length),
            ),
          }}
          asOf={texts.asOf}
          labelHeader={split === 'fund' ? texts.headFund : texts.headType}
          valueHeader={texts.headValue}
          locale={locale}
        />
        <ChartLine
          title={texts.line}
          note={texts.lineNote}
          series={[
            {
              name: texts.lineValue,
              points: since.map((p) => ({ date: p.date, value: p.value })),
              format: k,
            },
            {
              name: texts.linePaid,
              points: since.map((p) => ({ date: p.date, value: p.paid })),
              format: k,
            },
          ]}
          summary={texts.lineSummary}
          asOf={texts.asOf}
          periods={
            history.length > 2
              ? {
                  options: [
                    { value: 'y1', label: texts.periods.y1 },
                    { value: 'y3', label: texts.periods.y3 },
                    { value: 'all', label: texts.periods.all },
                  ],
                  value: period,
                  onChange: (value) => setPeriod(value as typeof period),
                }
              : undefined
          }
          zeroBased
          locale={locale}
        />
      </section>

      <DataTable<Row>
        id="cap-pos"
        caption={texts.positions}
        note={texts.positionsNote}
        stack
        rowLink
        rows={rows}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'fund',
            header: texts.cols.fund,
            cell: (row) =>
              row.linked === false ? (
                row.name
              ) : (
                <NextLink className="iv-link iv-rowlink" href={`/portefeuille/${row.id}`}>
                  {row.name}
                </NextLink>
              ),
            sub: (row) => row.kind,
          },
          {
            key: 'status',
            header: texts.cols.status,
            cell: (row) => <Badge tone={row.status.tone}>{row.status.label}</Badge>,
          },
          { key: 'units', header: texts.cols.units, numeric: true, cell: (row) => row.units },
          {
            key: 'nav',
            header: texts.cols.nav,
            numeric: true,
            cell: (row) => row.nav,
            sub: (row) => row.navAt,
          },
          { key: 'value', header: texts.cols.value, numeric: true, cell: (row) => row.value },
          {
            key: 'gain',
            header: texts.cols.gain,
            numeric: true,
            cell: (row): ReactNode => <Signed value={row.gain} text={row.gainText} />,
          },
        ]}
        locale={locale}
      />
    </>
  )
}

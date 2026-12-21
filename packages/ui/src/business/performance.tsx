'use client'

import { type ReactNode, useId } from 'react'
import { Button } from '../app/actions'
import { Badge, TermHelp } from '../app/feedback'
import { SegmentedControl } from '../app/inputs'
import { cx, fill, formatAmount, formatNumber, formatPercent, tx, type WithLocale } from '../core'

// The figures of a holding or a portfolio, in three views (D0 v46, socle 4.4).

export type PerfView = 'simple' | 'detailed' | 'complete'

/**
 * The net annual rate (TRI net): `final` once the fund is liquidated, « à date » until then;
 * `'too-recent'` while the first payment is less than twelve months old.
 */
export type PerfRate = { value: number; final?: boolean } | 'too-recent'

/** One line of the complete view: an entity (`entity`, its subtotals) or one of its funds. */
export type PerfRow = {
  name: string
  entity?: boolean
  committed: number
  called: number
  uncalled: number
  distributed: number
  residual: number
  dpi: number
  rvpi: number
  tvpi: number
  irr: PerfRate
}

/** The group's total, in the table's foot (« Total du groupe »). */
export type PerfTotal = Omit<PerfRow, 'name' | 'entity'>

export type PerfTerm = 'multiple' | 'dpi' | 'rvpi' | 'tvpi'
type Term = PerfTerm

/**
 * PerformanceFigure (D0 v46): the figures of a holding or a portfolio, computed for a holder
 * from the ledger and the last NAV, given already computed (nothing is computed on the screen,
 * only formatted). Simple view, a retail investor's default: the value of the units, the amount
 * paid in, the distributions received, the gain or the loss (sign and word, never colour alone),
 * « Multiple » and « Rendement annuel net ». Detailed view: the same six, the multiple named
 * « (TVPI) », then DPI and RVPI, each acronym a TermHelp opened upwards: it loses nothing. Complete view,
 * for LP teams: by entity and fund, the group's total in the foot, and « Exporter » (a
 * spreadsheet). The rate is « à date » until the fund is liquidated, and a line says why;
 * « définitif » after; « Trop récent pour être calculé » before twelve months. Every view carries
 * the date of its NAV and the past-performance line. The switch (« Vue des chiffres ») changes
 * the view in place and the focus stays on it.
 */
export function PerformanceFigure({
  title,
  view,
  views = ['simple', 'detailed'],
  onView,
  navDate,
  figures,
  table,
  onExport,
  help = true,
  definitions,
  onLexicon,
  onAsk,
  level = 3,
  columns,
  detailedAs = 'acronyms',
  labels,
  subs,
  notes,
  locale,
}: {
  /** « Vos chiffres », « Chiffres du groupe ». */
  title: string
  /** The title is an `h2` or an `h3`, by its place in the page (D0 v49); the same form. */
  level?: 2 | 3
  /** 3: three figures a row in a wide column (`.iv-perf__grid--3`, D0 v49), four in the detailed
   * view (`.iv-perf__grid--4`), two under 600 px. */
  columns?: 3
  /**
   * How the detailed view reads (the owner, 14 December 2026: it adds, it removes nothing).
   * « acronyms », the investor's (D1 v290): « Valeur restante », « Versé », « Distribué », the
   * gain, then TVPI, DPI, RVPI and the rate, four a row. « simple », the adviser's (D2
   * `PAR-25-etats`): the simple view's six, « Multiple (TVPI) », then DPI and RVPI with a line.
   */
  detailedAs?: 'acronyms' | 'simple'
  view: PerfView
  /** The views offered; with one, no switch (a liquidated fund's page). */
  views?: PerfView[]
  onView?: (view: PerfView) => void
  /** The date of the NAV the figures are computed with, formatted (« 30/09/2026 »). */
  navDate: string
  /** The simple and detailed views. `multiple` is the TVPI. */
  figures?: {
    value: number
    paid: number
    distributed: number
    gain: number
    dpi: number
    rvpi: number
    multiple: number
    rate: PerfRate
  }
  /** The complete view: the entities, each followed by its funds, and the group's total. */
  table?: { rows: PerfRow[]; total: PerfTotal }
  /** « Exporter », in the complete view. */
  onExport?: () => void
  /** Acronyms as TermHelp; false in the partners' space and the back office (D0 v33). */
  help?: boolean
  /**
   * The help's definitions from the shared lexicon (a portal's `glossary`): given, a term without
   * one is written plain, never with the kit's own sentence.
   */
  definitions?: Partial<Record<Term, ReactNode>>
  /** « Voir le lexique », told which term asked. */
  onLexicon?: (term: Term) => void
  onAsk?: () => void
  /**
   * The lines under a figure, in the screen's words (D1 `Portefeuille`, `Position`, kit
   * addition): « 331 parts à 158,51 €, au 13/11/2026 », « dont 1 500,00 € de frais d'entrée »;
   * The value keeps « au {date} » when none is given. Several lines, each its own: « dont
   * 8 006,00 € de rachats », then « distributions selon les rapports au 30/06/2026 » (D1 v273).
   */
  subs?: Partial<Record<'value' | 'paid' | 'distributed' | 'gain', ReactNode | ReactNode[]>>
  /**
   * The simple view's names in the screen's words (kit addition): « Distributions et rachats
   * reçus » once a redemption is paid (D1 v272), in both views.
   */
  labels?: { distributed?: ReactNode }
  /**
   * The notes in the screen's words (kit addition): the date of the values, when a portfolio's
   * funds are valued on different days; `received`, what the sums received hold, after it, by
   * view (« Les rachats versés comptent dans les sommes reçues… », « …dans « Distribué » et dans
   * le DPI… », D1 v272-v273); the « à date » line (« par vos fonds »).
   */
  notes?: {
    nav?: ReactNode
    received?: Partial<Record<'simple' | 'detailed', ReactNode>>
    todate?: ReactNode
  }
} & WithLocale) {
  const amount = (value: number, decimals = 2) => formatAmount(value, { locale, decimals })
  const ratio = (value: number) => `${formatNumber(value, locale, 2)}x`
  const at = fill(tx('ui.perf.at', locale), { date: navDate })
  const term = (name: Term, label: string) =>
    help && (!definitions || definitions[name]) ? (
      <TermHelp
        term={label}
        definition={definitions?.[name] ?? tx(`ui.perf.def.${name}`, locale)}
        onLexicon={onLexicon && (() => onLexicon(name))}
        onAsk={onAsk}
        up
        locale={locale}
      >
        {label}
      </TermHelp>
    ) : (
      label
    )
  const complete = view === 'complete'
  const detailed = view === 'detailed'
  const rate = figures?.rate
  const Title = level === 2 ? 'h2' : 'h3'
  // The section is named by its title, as D1 v273 writes it (`aria-labelledby`).
  const titleId = useId()
  const gainValue = figures && <Signed value={figures.gain} text={amount(Math.abs(figures.gain))} />
  // The simple view's six figures; the detailed view keeps them in D2's reading (`detailedAs`
  // « simple »), the multiple then named « (TVPI) ».
  const six = figures
    ? [
        <Item
          key="value"
          label={tx('ui.perf.value', locale)}
          value={amount(figures.value)}
          sub={subs?.value ?? at}
        />,
        <Item
          key="paid"
          label={tx('ui.perf.paid', locale)}
          value={amount(figures.paid)}
          sub={subs?.paid}
        />,
        <Item
          key="distributed"
          label={labels?.distributed ?? tx('ui.perf.distributions', locale)}
          value={amount(figures.distributed)}
          sub={subs?.distributed}
        />,
        <Item
          key="gain"
          label={tx(figures.gain < 0 ? 'ui.perf.loss' : 'ui.perf.gain', locale)}
          value={gainValue}
          sub={subs?.gain}
        />,
        <Item
          key="multiple"
          label={
            detailed ? (
              <>
                {term('multiple', tx('ui.perf.multiple', locale))}{' '}
                {tx('ui.perf.tvpi.paren', locale)}
              </>
            ) : (
              term('multiple', tx('ui.perf.multiple', locale))
            )
          }
          value={ratio(figures.multiple)}
        />,
      ]
    : []
  const dpiItem = (line: boolean) =>
    figures && (
      <Item
        key="dpi"
        label={term('dpi', tx('ui.perf.dpi', locale))}
        value={ratio(figures.dpi)}
        sub={line ? tx('ui.perf.dpi.sub', locale) : undefined}
      />
    )
  const rvpiItem = (line: boolean) =>
    figures && (
      <Item
        key="rvpi"
        label={term('rvpi', tx('ui.perf.rvpi', locale))}
        value={ratio(figures.rvpi)}
        sub={line ? tx('ui.perf.rvpi.sub', locale) : undefined}
      />
    )
  const rateItem = rate !== undefined && (
    <div key="rate" className="iv-perf__item">
      <dt>{tx('ui.perf.rate', locale)}</dt>
      <dd>
        {rate === 'too-recent' ? (
          <>
            <span className="iv-perf__value iv-perf__value--na">
              {tx('ui.perf.recent', locale)}
            </span>
            <span className="iv-perf__sub">{tx('ui.perf.recent.sub', locale)}</span>
          </>
        ) : (
          <span className="iv-perf__value">
            {formatPercent(rate.value, { locale })}
            <Badge tone="plain">
              {tx(rate.final ? 'ui.perf.final' : 'ui.perf.todate', locale)}
            </Badge>
          </span>
        )}
      </dd>
    </div>
  )
  return (
    <section className="iv-perf" aria-labelledby={titleId}>
      <div className="iv-perf__head">
        <Title id={titleId}>{title}</Title>
        {(views.length > 1 || (complete && onExport)) && (
          <div className="iv-hstack">
            {views.length > 1 && (
              <SegmentedControl
                label={tx('ui.perf.views', locale)}
                options={views.map((value) => ({
                  value,
                  label: tx(`ui.perf.view.${value}`, locale),
                }))}
                value={view}
                onChange={(value) => onView?.(value)}
              />
            )}
            {complete && onExport && (
              <Button variant="secondary" size="sm" icon="download" onClick={onExport}>
                {tx('ui.perf.export', locale)}
                <span className="iv-sr">{tx('ui.perf.export.sr', locale)}</span>
              </Button>
            )}
          </div>
        )}
      </div>
      {complete && table && (
        <PerfTable rows={table.rows} total={table.total} navDate={navDate} locale={locale} />
      )}
      {!complete && figures && (
        <dl
          className={cx(
            'iv-perf__grid',
            columns === 3 && (detailed ? 'iv-perf__grid--4' : 'iv-perf__grid--3'),
          )}
        >
          {(view === 'simple'
            ? [...six, rateItem]
            : detailedAs === 'simple'
              ? [...six, rateItem, dpiItem(true), rvpiItem(true)]
              : [
                  // D1 v290 `PortefeuilleDetail`: the amounts under their names, the gain, then
                  // TVPI (the simple view's multiple), DPI, RVPI and the rate.
                  <Item
                    key="residual"
                    label={tx('ui.perf.residual', locale)}
                    value={amount(figures.value)}
                    sub={subs?.value ?? at}
                  />,
                  <Item
                    key="paid"
                    label={tx('ui.perf.paid.short', locale)}
                    value={amount(figures.paid)}
                    sub={subs?.paid}
                  />,
                  <Item
                    key="distributed"
                    label={tx('ui.perf.distributed', locale)}
                    value={amount(figures.distributed)}
                    sub={subs?.distributed}
                  />,
                  <Item
                    key="gain"
                    label={tx(figures.gain < 0 ? 'ui.perf.loss' : 'ui.perf.gain', locale)}
                    value={gainValue}
                    sub={tx('ui.perf.gain.detailed', locale)}
                  />,
                  <Item
                    key="tvpi"
                    label={term('tvpi', tx('ui.perf.tvpi', locale))}
                    value={ratio(figures.multiple)}
                  />,
                  dpiItem(false),
                  rvpiItem(false),
                  rateItem,
                ]
          ).filter(Boolean)}
        </dl>
      )}
      <div className="iv-perf__notes">
        <p>
          {complete
            ? tx('ui.perf.note.complete', locale)
            : (notes?.nav ?? fill(tx('ui.perf.note.nav', locale), { date: navDate }))}
        </p>
        {!complete && notes?.received?.[view] && <p>{notes.received[view]}</p>}
        {rate !== undefined && rate !== 'too-recent' && (
          <p>
            {rate.final
              ? tx('ui.perf.note.final', locale)
              : (notes?.todate ?? tx('ui.perf.note.todate', locale))}
          </p>
        )}
        <p>{tx('ui.perf.note.past', locale)}</p>
      </div>
    </section>
  )
}

function Item({
  label,
  value,
  sub,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode | ReactNode[]
}) {
  const lines = (Array.isArray(sub) ? sub : [sub]).filter(Boolean)
  return (
    <div className="iv-perf__item">
      <dt>{label}</dt>
      <dd>
        <span className="iv-perf__value">{value}</span>
        {lines.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines are fixed, in this order
          <span key={i} className="iv-perf__sub">
            {line}
          </span>
        ))}
      </dd>
    </div>
  )
}

/**
 * The rows with a key each: a fund is named under its entity, since two entities of a group may
 * hold the same fund (and an entity's name twice, by its rank).
 */
function keyed(rows: PerfRow[]) {
  const seen = new Map<string, number>()
  let entity = ''
  return rows.map((row) => {
    if (row.entity) entity = row.name
    const base = row.entity ? `e:${row.name}` : `f:${entity}/${row.name}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { key: n ? `${base}#${n}` : base, row }
  })
}

/** A gain or a loss: the sign written (« + », the true minus « − »), and the data colour. */
function Signed({ value, text }: { value: number; text: string }) {
  if (value === 0) return text
  return (
    <span className={value > 0 ? 'iv-amount iv-amount--pos' : 'iv-amount iv-amount--neg'}>
      {`${value > 0 ? '+' : '−'} ${text}`}
    </span>
  )
}

/** The complete view's table: a named region that scrolls by the keyboard, true `th` heads. */
function PerfTable({
  rows,
  total,
  navDate,
  locale,
}: { rows: PerfRow[]; total: PerfTotal; navDate: string } & WithLocale) {
  const caption = useId()
  const amount = (value: number) => formatAmount(value, { locale, decimals: 0 })
  const ratio = (value: number) => `${formatNumber(value, locale, 2)}x`
  const cells = (row: PerfRow) => (
    <>
      <th scope="row">{row.name}</th>
      {[row.committed, row.called, row.uncalled, row.distributed, row.residual].map((value, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed, in this order
        <td key={i} className="is-num">
          {amount(value)}
        </td>
      ))}
      {[row.dpi, row.rvpi, row.tvpi].map((value, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed, in this order
        <td key={`r${i}`} className="is-num">
          {ratio(value)}
        </td>
      ))}
      <td className="is-num">
        {row.irr === 'too-recent' ? (
          <span className="iv-perf__sub">{tx('ui.perf.recent.short', locale)}</span>
        ) : (
          formatPercent(row.irr.value, { locale })
        )}
      </td>
    </>
  )
  const heads = [
    'ui.perf.committed',
    'ui.perf.called',
    'ui.perf.uncalled',
    'ui.perf.distributed',
    'ui.perf.residual',
  ] as const
  const ratios = ['ui.perf.dpi', 'ui.perf.rvpi', 'ui.perf.tvpi'] as const
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls sideways is reached by the keyboard (D0 v46)
    <div className="iv-perf__table" tabIndex={0} role="region" aria-labelledby={caption}>
      <table className="iv-datatable">
        <caption id={caption}>{fill(tx('ui.perf.caption', locale), { date: navDate })}</caption>
        <thead>
          <tr>
            <th scope="col">{tx('ui.perf.col.name', locale)}</th>
            {heads.map((key) => (
              <th key={key} scope="col" className="is-num">
                {tx(key, locale)}
              </th>
            ))}
            {ratios.map((key) => (
              <th key={key} scope="col" className="is-num">
                {tx(key, locale)}
              </th>
            ))}
            <th scope="col" className="is-num">
              {tx('ui.perf.irr', locale)}
            </th>
          </tr>
        </thead>
        <tbody>
          {keyed(rows).map(({ key, row }) => (
            <tr key={key} className={row.entity ? 'is-entity' : undefined}>
              {cells(row)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>{cells({ ...total, name: tx('ui.perf.total', locale) })}</tr>
        </tfoot>
      </table>
    </div>
  )
}

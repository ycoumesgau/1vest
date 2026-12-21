'use client'

import type { Locale } from '@1vest/i18n'
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { ChartCaption, type ChartHeadProps } from '../app/chart-caption'
import { SegmentedControl } from '../app/inputs'
import { cx, fill, formatDate, formatPercent, Icon, tx, vars, type WithLocale } from '../core'
import { type Cell, DATA_COLOURS, niceTicks, treemapAreas } from '../helpers'
import { dateTicksOf } from './chart-ticks'

/** The width of a container, measured, so that a chart is redrawn at its width, never scaled. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0)
      if (next > 0) setWidth(next)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** The data of a chart as a table, under « Voir les données ». */
function DataDetails({
  headers,
  rows,
  numeric,
  open,
  locale,
}: {
  headers: string[]
  rows: ReactNode[][]
  /** Columns aligned right, from 0. */
  numeric: number[]
  /** Shown open, when it stands in for the chart. */
  open?: boolean
} & WithLocale) {
  return (
    <details open={open}>
      <summary>{tx('ui.chart.data', locale)}</summary>
      <table className="iv-datatable iv-datatable--compact">
        <thead>
          <tr>
            {headers.map((header, i) => (
              <th key={header} scope="col" className={numeric.includes(i) ? 'is-num' : undefined}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows of a fixed table
            <tr key={r}>
              {row.map((cell, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: cells of a fixed row
                <td key={i} className={numeric.includes(i) ? 'is-num' : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

function AsOf({ children }: { children: ReactNode }) {
  return (
    <p className="iv-chart__asof">
      <Icon name="calendar" />
      {children}
    </p>
  )
}

// ---------- ChartDonut ----------

export type Slice = { label: string; value: number; display: string }

/**
 * ChartDonut: the shares of a whole (by fund, by asset class), the total in the centre, the
 * legend with each amount and share. Shares are rounded to whole percents.
 */
export function ChartDonut({
  id,
  title,
  note,
  action,
  actionNote,
  slices,
  center,
  asOf,
  labelHeader,
  valueHeader,
  control,
  decimals = 0,
  table = true,
  locale,
}: {
  id: string
  title: ReactNode
  note?: ReactNode
  /** The share's decimals: one where the frame writes « 28,5 % » (D1 `Portefeuille`). */
  decimals?: 0 | 1
  /**
   * « Voir les données » under the ring. D1 `Portefeuille` draws none: its legend already
   * writes every value and share as text.
   */
  table?: boolean
  /** A setting under the caption (« Par fonds », « Par type de fonds », D1 `Portefeuille`). */
  control?: ReactNode
  slices: Slice[]
  /**
   * The total and what it counts (« 6 fonds »). Up to twelve characters fit the ring; past
   * that, write the total in millions (« 1,25 M€ »), as D0 says.
   */
  center: { value: string; sub: string }
  asOf: ReactNode
  labelHeader: string
  valueHeader: string
} & ChartHeadProps &
  WithLocale) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1
  // The share, written by Intl in the page's language (« 28 % », « 28% »).
  const step = 10 ** decimals
  const pct = (value: number) =>
    formatPercent(Math.round((value / total) * 100 * step) / step, { locale, decimals })
  let offset = 0
  return (
    <figure className="iv-chart">
      <ChartCaption id={id} title={title} note={note} action={action} actionNote={actionNote} />
      {control && <div className="iv-chart__control">{control}</div>}
      {/* Nine characters fit in the ring; ten to twelve take the smaller figure (D0 v14). */}
      <div className={cx('iv-donut', center.value.length > 9 && 'iv-donut--long')}>
        <div className="iv-donut__ring">
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: labelled by the figure's caption */}
          <svg viewBox="0 0 36 36" role="img" aria-labelledby={id}>
            {slices.map((slice, i) => {
              const share = (slice.value / total) * 100
              const circle = (
                <circle
                  key={slice.label}
                  cx="18"
                  cy="18"
                  r="15.9155"
                  stroke={`var(--data-${(i % DATA_COLOURS) + 1})`}
                  strokeDasharray={`${Math.max(0, share - 0.7).toFixed(2)} ${(100 - Math.max(0, share - 0.7)).toFixed(2)}`}
                  strokeDashoffset={(-offset).toFixed(2)}
                />
              )
              offset += share
              return circle
            })}
          </svg>
          <div className="iv-donut__center">
            <b>{center.value}</b>
            <span>{center.sub}</span>
          </div>
        </div>
        <ul className="iv-legendlist">
          {slices.map((slice, i) => (
            <li key={slice.label}>
              <i style={{ background: `var(--data-${(i % DATA_COLOURS) + 1})` }} />
              <span>{slice.label}</span>
              <b>{slice.display}</b>
              <span>{pct(slice.value)}</span>
            </li>
          ))}
        </ul>
      </div>
      <AsOf>{asOf}</AsOf>
      {table && (
        <DataDetails
          headers={[labelHeader, valueHeader, tx('ui.chart.share', locale)]}
          rows={slices.map((slice) => [slice.label, slice.display, pct(slice.value)])}
          numeric={[1, 2]}
          locale={locale}
        />
      )}
    </figure>
  )
}

// ---------- ChartTreemap ----------

const area = (cell: Cell) => `${cell.r1}/${cell.c1}/${cell.r2}/${cell.c2}`

/**
 * ChartTreemap: what is held through the funds, by sector: the surface says the share. Wide at
 * 16:9, tall at 4:5 on a phone (`--area-compact`).
 */
export function ChartTreemap({
  title,
  note,
  action,
  actionNote,
  label,
  items,
  asOf,
  labelHeader,
  locale,
}: {
  title: ReactNode
  note?: ReactNode
  /** « Exposition par secteur », the name of the list. */
  label: string
  items: { label: string; value: number; display: string }[]
  asOf: ReactNode
  labelHeader: string
} & ChartHeadProps &
  WithLocale) {
  const wide = treemapAreas(
    items.map((item) => item.value),
    16 / 9,
  )
  const tall = treemapAreas(
    items.map((item) => item.value),
    4 / 5,
  )
  return (
    <figure className="iv-chart">
      <ChartCaption title={title} note={note} action={action} actionNote={actionNote} />
      <ul className="iv-treemap" aria-label={label}>
        {items.map((item, i) => (
          <li
            key={item.label}
            style={{
              ...vars({
                '--area': area(wide[i] as Cell),
                '--area-compact': area(tall[i] as Cell),
              }),
              background: `var(--data-${(i % DATA_COLOURS) + 1})`,
            }}
          >
            <span className="iv-treemap__tag">
              <b>{item.label}</b>
              <span>{item.display}</span>
            </span>
          </li>
        ))}
      </ul>
      <AsOf>{asOf}</AsOf>
      <DataDetails
        headers={[labelHeader, tx('ui.chart.share', locale)]}
        rows={items.map((item) => [item.label, item.display])}
        numeric={[1]}
        locale={locale}
      />
    </figure>
  )
}

// ---------- ChartTimeline ----------

export type FlowPeriod = {
  label: string
  /** Called amounts, as positive numbers (drawn under the axis). */
  call: number
  /** Distributed amounts (drawn above). */
  dist: number
  /** A planned call (dashed), not certain. */
  planned?: boolean
}

/**
 * ChartTimeline: what was called (under the axis), distributed (above) and planned (dashed),
 * by period, with « Aujourd'hui » before the first planned period. Redrawn at its width; eight
 * periods at most on screen, more scroll. A screen may name its legend in its own words, put a
 * note inside the figure, and spread the periods across the box (D1 v236 `Engagements`, #648).
 */
export function ChartTimeline({
  id,
  title,
  note,
  action,
  actionNote,
  periods,
  asOf,
  format,
  headers,
  legend,
  footnote,
  spread = false,
  compactTable = false,
  locale,
}: {
  id: string
  title: ReactNode
  note?: ReactNode
  periods: FlowPeriod[]
  asOf: ReactNode
  /** How a value is written by its bar (« -30 », « +8 »), with its sign. */
  format: (value: number) => string
  /** Period, calls, distributions (with their unit). */
  headers: [string, string, string]
  /** The legend in the screen's words (« Appels de fonds payés »); the kit's by default. */
  legend?: { calls?: string; dists?: string; planned?: string }
  /** A note inside the figure, after the bars and before the date (`.iv-chart__note`). */
  footnote?: ReactNode
  /**
   * The periods spread across the box's width, and the figure as wide as its column (D1
   * `Engagements`); by default a period's step is 96 px at most, and the figure keeps its width.
   */
  spread?: boolean
  /**
   * Where the periods need more than the box's width (a phone), the data table open in place of
   * the bars and their legend, rather than a chart that scrolls sideways (D1 suite v9
   * `MPortefeuilleInstit`, #721 point 24).
   */
  compactTable?: boolean
  locale?: Locale
} & ChartHeadProps) {
  const [box, measured] = useWidth<HTMLDivElement>(580)
  const fit = (measured - 48) / Math.max(1, Math.min(periods.length, 8))
  const step = Math.max(56, spread ? fit : Math.min(96, fit))
  const W = Math.max(measured, 48 + step * periods.length)
  const H = 222
  const axis = 104
  const maxCall = Math.max(1, ...periods.map((p) => p.call))
  const maxDist = Math.max(1, ...periods.map((p) => p.dist))
  // The tallest call leaves room for its figure above the years (DS specimen: 67.5 px at most).
  const scale = Math.min(78 / maxDist, 68 / maxCall)
  const bar = Math.min(24, step / 3)
  const todayAt = periods.findIndex((p) => p.planned)
  // A phone: even eight periods would not fit the box at their narrowest step.
  const asTable = compactTable && fit < 56
  const table = (
    <DataDetails
      headers={headers}
      rows={periods.map((p) => [
        p.planned ? `${p.label} ${tx('ui.flow.planned_suffix', locale)}` : p.label,
        p.call ? format(-p.call) : '0',
        p.dist ? format(p.dist) : '0',
      ])}
      numeric={[1, 2]}
      open={asTable}
      locale={locale}
    />
  )
  return (
    <figure className="iv-chart iv-flow" style={spread ? { maxWidth: 'none' } : undefined}>
      <ChartCaption id={id} title={title} note={note} action={action} actionNote={actionNote} />
      {!asTable && (
        <ul className="iv-chartlegend">
          <li>
            <i style={{ background: 'var(--data-1)' }} />
            {legend?.calls ?? tx('ui.flow.calls', locale)}
          </li>
          <li>
            <i style={{ background: 'var(--data-3)' }} />
            {legend?.dists ?? tx('ui.flow.dists', locale)}
          </li>
          {todayAt >= 0 && (
            <li>
              <i className="is-plan" />
              {legend?.planned ?? tx('ui.flow.planned', locale)}
            </li>
          )}
        </ul>
      )}
      {/* When the periods are wider than the box (a phone, or more than eight periods), the chart
          scrolls sideways: it is then a region named by the caption that takes the focus, so the
          keyboard can scroll it (WCAG 2.1.1). When nothing scrolls, it is no tab stop. */}
      {/* The same box measured with the bars and with the table: back to the bars once they fit. */}
      <div
        ref={box}
        className={asTable ? undefined : 'iv-flow__scroll'}
        {...(!asTable && W > measured ? scrolls(id) : {})}
      >
        {asTable ? null : (
          // biome-ignore lint/a11y/noSvgWithoutTitle: labelled by the figure's caption
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-labelledby={id}>
            <line className="axis" x1="44" x2={W - 4} y1={axis} y2={axis} />
            {periods.map((p, i) => {
              const x0 = 54 + i * step
              const mid = x0 + bar
              const callH = p.call * scale
              const distH = p.dist * scale
              return (
                <g key={p.label}>
                  {p.call > 0 && (
                    <>
                      <rect
                        className={p.planned ? 'bar-plan' : 'bar-call'}
                        x={x0}
                        y={axis + 1}
                        width={bar}
                        height={Math.max(2, callH)}
                        rx="2"
                      />
                      <text
                        className="num"
                        textAnchor="middle"
                        x={x0 + bar / 2}
                        y={axis + callH + 15}
                      >
                        {format(-p.call)}
                      </text>
                    </>
                  )}
                  {p.dist > 0 && (
                    <>
                      <rect
                        className="bar-dist"
                        x={x0 + bar + 2}
                        y={axis - distH}
                        width={bar}
                        height={Math.max(2, distH)}
                        rx="2"
                      />
                      <text
                        className="num"
                        textAnchor="middle"
                        x={x0 + bar * 1.5 + 2}
                        y={axis - distH - 5}
                      >
                        {format(p.dist)}
                      </text>
                    </>
                  )}
                  <text textAnchor="middle" x={mid} y="214">
                    {p.label}
                  </text>
                </g>
              )
            })}
            {todayAt > 0 && (
              <>
                <line
                  className="today"
                  x1={54 + todayAt * step - (step - 2 * bar) / 2}
                  x2={54 + todayAt * step - (step - 2 * bar) / 2}
                  y1="24"
                  y2="198"
                />
                <text textAnchor="middle" x={54 + todayAt * step - (step - 2 * bar) / 2} y="18">
                  {tx('ui.flow.today', locale)}
                </text>
              </>
            )}
          </svg>
        )}
      </div>
      {asTable && table}
      {footnote && <p className="iv-chart__note">{footnote}</p>}
      <AsOf>{asOf}</AsOf>
      {!asTable && table}
    </figure>
  )
}

// ---------- ChartLine ----------

export type LinePoint = { date: string; value: number }
export type LineSeries = {
  /** Written at the end of the line (« Valeur », « Investi »); left out for one series. */
  name?: string
  points: LinePoint[]
  /** How a value is written (`formatAmount`). */
  format: (value: number) => string
}

const monthYear = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso))

const QUARTER_ENDS = ['03-31', '06-30', '09-30', '12-31']
const quarterOf = (iso: string) => QUARTER_ENDS.indexOf(iso.slice(5, 10)) + 1
/** « T2 2025 » / « Q2 2025 »: a quarter end's date on the axis. */
const quarterYear = (iso: string, locale: Locale) =>
  fill(tx('ui.line.quarter', locale), { q: quarterOf(iso), y: iso.slice(0, 4) })

/**
 * ChartLine: a value through time (a NAV history, or a portfolio against what was invested).
 * One series in `data-1`; a second, dashed in `data-3` and drawn in steps. The plot is a slider
 * (« Lire une valeur sur la courbe »): arrows, Home and End read a point, also by pointer. R2 is
 * always written; an axis that does not start at zero says so in the caption (the consumer's
 * note). Redrawn at its width, never scaled.
 */
export function ChartLine({
  title,
  note,
  action,
  actionNote,
  series,
  summary,
  asOf,
  periods,
  zeroBased,
  footnote,
  table,
  ticks: dateUnit,
  loading,
  locale = 'fr',
}: {
  title: ReactNode
  /** Unit and remarks (« Part A, en euros. L'axe ne commence pas à zéro. »). */
  note?: ReactNode
  /** One or two series, over the same dates. */
  series: [LineSeries] | [LineSeries, LineSeries]
  /** The sentence read by screen readers. */
  summary: string
  /** « Dernière valeur liquidative : 30/09/2026 ». */
  asOf: ReactNode
  /** The period selector, when the screen offers one. */
  periods?: {
    options: { value: string; label: string }[]
    value: string
    onChange: (v: string) => void
  }
  /** Starts the axis at zero (required for a comparison with invested amounts). */
  zeroBased?: boolean
  /**
   * A remark said before R2 in the note under the plot; R2 always ends it (D1 v286 `Engagements`:
   * « L'écart entre les deux courbes est le gain ou la perte à date. … »).
   */
  footnote?: ReactNode
  /** The data table's own column heads, date first, when the screen names them (D1 v286). */
  table?: { headers: string[] }
  /**
   * The dates of the axis by quarter (« T2 2025 »), when every point is a quarter end (D1 v286
   * `Engagements`, `EngagementsUneEntite`, #721 point 24); by month otherwise.
   */
  ticks?: 'quarter'
  loading?: boolean
  locale?: Locale
} & ChartHeadProps) {
  const id = useId()
  const [box, measured] = useWidth<HTMLDivElement>(528)
  const [reading, setReading] = useState<number | null>(null)
  const main = series[0]
  const n = main.points.length
  if (loading) {
    return (
      <figure className="iv-chart iv-line" aria-busy="true">
        <ChartCaption title={title} note={note} action={action} actionNote={actionNote} />
        <div className="iv-line__wait">
          <span className="iv-skeleton iv-line__wait-bar" />
          <span className="iv-skeleton" style={{ height: 200 }} />
        </div>
        <p className="iv-sr" role="status">
          {tx('ui.line.loading', locale)}
        </p>
      </figure>
    )
  }
  if (n < 2) {
    const only = main.points[0]
    return (
      <figure className="iv-chart iv-line">
        <ChartCaption title={title} note={note} action={action} actionNote={actionNote} />
        <div className="iv-line__empty">
          <Icon name="history" />
          <p>
            {tx('ui.line.one', locale)}{' '}
            {only &&
              `${tx('ui.line.first', locale)} ${main.format(only.value)} ${tx('ui.line.at', locale)} ${formatDate(only.date, locale)}.`}
          </p>
        </div>
      </figure>
    )
  }
  const W = Math.max(280, measured)
  const H = 236
  const left = 36
  const right = W - 8
  const top = 16
  const bottom = 202
  const t0 = new Date(main.points[0]?.date ?? 0).getTime()
  const t1 = new Date(main.points[n - 1]?.date ?? 0).getTime()
  const xOf = (iso: string) =>
    left + ((new Date(iso).getTime() - t0) / (t1 - t0 || 1)) * (right - left)
  const all = series.flatMap((s) => s.points.map((p) => p.value))
  const lo = zeroBased ? 0 : Math.min(...all)
  const hi = Math.max(...all)
  const ticks = niceTicks(lo, hi, 3)
  const yMin = zeroBased ? 0 : Math.min(lo, ticks[0] ?? lo)
  // Headroom above the highest point to write the last value.
  const yMax = hi + (hi - yMin) * 0.16
  const yOf = (v: number) => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top - 8)
  const path = (s: LineSeries, steps: boolean) =>
    s.points
      .map((p, i) => {
        const x = xOf(p.date).toFixed(1)
        const y = yOf(p.value).toFixed(1)
        if (i === 0) return `M${x} ${y}`
        return steps ? `H${x}V${y}` : `L${x} ${y}`
      })
      .join('')
  const dateTicks = dateTicksOf(n, right - left)
  const byQuarter = dateUnit === 'quarter' && main.points.every((p) => quarterOf(p.date) > 0)
  const valueAt = (i: number) =>
    series.map((s) => {
      const p = s.points[i]
      if (!p) return ''
      return s.name ? `${s.name} ${s.format(p.value)}` : s.format(p.value)
    })
  const textOf = (i: number) =>
    `${formatDate(main.points[i]?.date ?? '', locale)} : ${valueAt(i).join(', ')}`
  const index = reading ?? n - 1
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? Math.min(n - 1, index + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? Math.max(0, index - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? n - 1
              : null
    if (next === null) return
    event.preventDefault()
    setReading(next)
  }
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * W
    let best = 0
    main.points.forEach((p, i) => {
      if (Math.abs(xOf(p.date) - x) < Math.abs(xOf(main.points[best]?.date ?? '') - x)) best = i
    })
    setReading(best)
  }
  const cx0 = xOf(main.points[index]?.date ?? '')
  const lines = [formatDate(main.points[index]?.date ?? '', locale), ...valueAt(index)]
  const tipW = Math.max(...lines.map((line) => line.length)) * 7 + 22
  const tipH = 26 + 18 * (lines.length - 1)
  const tipX = cx0 + 12 + tipW < W ? cx0 + 12 : cx0 - 12 - tipW
  const tipY = Math.max(4, Math.min(bottom - tipH, yOf(main.points[index]?.value ?? 0) - 52))
  const ends = series.map((s, k) => {
    const last = s.points[s.points.length - 1]
    if (!last) return null
    const y = yOf(last.value)
    const label = s.name ? `${s.name} ${s.format(last.value)}` : s.format(last.value)
    return { y, label, ty: k === 0 ? y - 11 : y + 19, k }
  })
  return (
    <figure className="iv-chart iv-line">
      <ChartCaption title={title} note={note} action={action} actionNote={actionNote} />
      {periods && (
        <div className="iv-line__bar">
          <SegmentedControl
            label={tx('ui.line.period', locale)}
            options={periods.options}
            value={periods.value}
            onChange={periods.onChange}
          />
        </div>
      )}
      <div
        ref={box}
        className={cx('iv-line__plot', reading !== null && 'is-reading')}
        role="slider"
        tabIndex={0}
        aria-label={tx('ui.line.read', locale)}
        aria-describedby={`${id}-s`}
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={index + 1}
        aria-valuetext={textOf(index)}
        onKeyDown={move}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setReading(null)}
        onBlur={() => setReading(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
          {ticks.map((v) => (
            <g key={v}>
              <line
                className={v === 0 && zeroBased ? 'axis' : 'grid'}
                x1={left}
                x2={right}
                y1={yOf(v)}
                y2={yOf(v)}
              />
              <text className="tick" textAnchor="end" x={left - 6} y={yOf(v) + 4}>
                {new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB').format(v)}
              </text>
            </g>
          ))}
          {dateTicks.map((i) => {
            const x = xOf(main.points[i]?.date ?? '')
            // A date near an edge is anchored inside the plot rather than cut by it.
            const anchor = x > right - 32 ? 'end' : x < left + 32 ? 'start' : 'middle'
            return (
              <text
                key={i}
                className="tick"
                textAnchor={anchor}
                x={anchor === 'end' ? right : x}
                y="224"
              >
                {byQuarter
                  ? quarterYear(main.points[i]?.date ?? '', locale)
                  : monthYear(main.points[i]?.date ?? '', locale)}
              </text>
            )
          })}
          {series[1] && <path className="line line--b" d={path(series[1], true)} />}
          <path className="line iv-anim-draw" d={path(main, false)} pathLength={1} />
          {ends.map(
            (end) =>
              end && (
                <g key={end.k}>
                  <circle
                    className={cx('dot', end.k === 1 && 'dot--b')}
                    cx={right}
                    cy={end.y}
                    r="4"
                  />
                  <text className="end" textAnchor="end" x={right} y={end.ty}>
                    {end.label}
                  </text>
                </g>
              ),
          )}
          <g className="cursor">
            <line className="guide" x1={cx0} x2={cx0} y1={top} y2={bottom} />
            {series.map((s, k) => {
              const p = s.points[index]
              return (
                p && (
                  <circle
                    key={s.name ?? k}
                    className={cx('ring', k === 1 && 'ring--b')}
                    cx={cx0}
                    cy={yOf(p.value)}
                    r="5"
                  />
                )
              )
            })}
            <g className="tip" transform={`translate(${tipX.toFixed(1)},${tipY.toFixed(1)})`}>
              <rect width={tipW} height={tipH + 18} rx="6" />
              {lines.map((line, k) => (
                <text key={line} className={k === 0 ? 'tick' : 'val'} x="10" y={18 + k * 18}>
                  {line}
                </text>
              ))}
            </g>
          </g>
        </svg>
      </div>
      <p className="iv-sr" id={`${id}-s`}>
        {summary}
      </p>
      <p className="iv-chart__note">
        {footnote ? <>{footnote} </> : null}
        {tx('ui.line.r2', locale)}
      </p>
      <AsOf>{asOf}</AsOf>
      <DataDetails
        headers={
          table?.headers ?? [
            tx('ui.line.date', locale),
            ...series.map((s) => s.name ?? tx('ui.line.value', locale)),
          ]
        }
        rows={main.points.map((p, i) => [
          formatDate(p.date, locale),
          ...series.map((s) => {
            const q = s.points[i]
            return q ? s.format(q.value) : ''
          }),
        ])}
        numeric={series.map((_, k) => k + 1)}
        locale={locale}
      />
    </figure>
  )
}

/** The attributes of a box that scrolls: a region named by `id`, a tab stop (WCAG 2.1.1). */
function scrolls(id: string) {
  return { role: 'region', 'aria-labelledby': id, tabIndex: 0 } as const
}

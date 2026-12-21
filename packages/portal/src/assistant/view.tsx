'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  BarChart,
  Button,
  ChartDonut,
  ChartLine,
  ChartTimeline,
  ChartTreemap,
  DataTable,
  fill,
  formatAmount,
  formatDate,
  formatNumber,
  formatPercent,
  Icon,
  List,
  ListItem,
  StackedBars,
  SummaryCard,
  ViewContainer,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ComponentProps, type ReactNode, useId, useState } from 'react'
import type { Audience } from '../core'
import type { Dataset, Unit, View, ViewComponent } from './present'

/**
 * A view Claire generated (foundations 11.3; MI-19), drawn with the kit's components only, from
 * the closed catalogue `core` fills: a component's figures are `core`'s, run from its tools under
 * the session's rights; this file only writes them. « Épingler à l'accueil » and « Exporter en
 * PDF » are the caller's (`ViewActions`, D0 v108).
 */

/** A figure in its unit, as the frames write it (« 6 952 € », « 28,5 % », « 1,04x »). */
export function formatValue(value: number, unit: Unit, locale: Locale): string {
  switch (unit) {
    case 'EUR':
      return formatAmount(value, { locale, decimals: Number.isInteger(value) ? 0 : 2 })
    case 'percent':
      return formatPercent(value, { locale, decimals: 1 })
    case 'multiple':
      return `${formatNumber(value, locale, 2)}x`
    default:
      return formatNumber(value, locale, Number.isInteger(value) ? 0 : 3)
  }
}

/** The columns `core`'s tools name (apps/core/src/domain/assistant/tools.ts), in the person's words. */
export const COLUMNS = new Set([
  'label',
  'value',
  'company',
  'sector',
  'country',
  'weight_percent',
  'page',
  'date',
  'type',
  'fund',
  'amount_eur',
  'state',
  'status',
  'client',
  'value_eur',
  'file_status',
  'awaiting',
  'class',
  'units',
  'nav_eur',
  'nav_date',
])

/** The key figures `core`'s tools name (`kind: 'figures'`), each with its words. */
export const FIGURES = new Set(['value', 'invested', 'distributed', 'gain'])

/** A key figure, in the person's words; a name `core` adds later stays as it is. */
const figure = (name: string, locale: Locale) =>
  FIGURES.has(name) ? t(`assistant.figure.${name}` as MessageKey, locale) : name

/** A table's column, in the person's words; a name `core` adds later stays as it is. */
const header = (column: string, locale: Locale) =>
  COLUMNS.has(column) ? t(`assistant.column.${column}` as MessageKey, locale) : column

const isoDay = /^\d{4}-\d{2}-\d{2}$/

function cellOf(value: string | number | null, column: string, locale: Locale): ReactNode {
  if (value === null) return ''
  if (typeof value === 'number') {
    if (column.endsWith('_eur')) return formatAmount(value, { locale })
    if (column.endsWith('_percent')) return formatPercent(value, { locale })
    // Units to the thousandth, as a register writes them (« 3 226,023 »).
    if (column === 'units') return formatNumber(value, locale, Number.isInteger(value) ? 0 : 3)
    return formatNumber(value, locale, Number.isInteger(value) ? 0 : 2)
  }
  // Key figures put in a table (`core`'s `asTable`): their names, as in the figures' card.
  if (column === 'label' && FIGURES.has(value)) return figure(value, locale)
  return isoDay.test(value) ? formatDate(value, locale) : value
}

/** The latest date a dataset says it is at, for the view's foot. */
export function asOfOf(view: View): string | null {
  const dates: string[] = []
  for (const c of view.components) {
    const d = c.data
    if (d.kind === 'series' && d.asOf) dates.push(d.asOf)
    if (d.kind === 'figures') for (const i of d.items) if (i.date) dates.push(i.date)
  }
  return (
    dates
      .map((d) => d.slice(0, 10))
      .sort()
      .at(-1) ?? null
  )
}

/** A view that names companies held through the funds carries R6 (the fund page's own mention). */
const throughFunds = (view: View) =>
  view.components.some((c) => c.source.tool === 'get_look_through')

/**
 * The lines a breakdown shows before « Voir plus » (the owner, 8 December 2026): `core` sends
 * them largest first, and ten say what matters without a chart the height of the page.
 */
export const FIRST_LINES = 10

/** A report's own « Autres » (« Other »), read last as `core` ranks it. */
const isOther = (label: string) => /^\s*(autres?|divers|others?)\s*$/i.test(label)

/**
 * A series' lines largest first, a report's « Autres » last, none at zero, as `core` ranks a view
 * it fills; ranked again here, so that a view kept from before (a conversation reopened, a pin
 * read in its words of then) reads so too, « Voir plus » included.
 */
export function rankedLines<T extends { label: string; value: number }>(items: readonly T[]): T[] {
  // Every line at zero (core refuses such a view now): kept as it was, never an empty chart.
  const kept = items.some((i) => i.value !== 0) ? items.filter((i) => i.value !== 0) : [...items]
  return kept.sort(
    (a, b) => Number(isOther(a.label)) - Number(isOther(b.label)) || b.value - a.value,
  )
}

/** One chart's pin (D0 v144): its state, and what its button does. */
export type ChartPin = {
  pinned: boolean
  pinning?: boolean
  /** Core's maximum, once a pin was refused at it: the button stays, unusable, its reason under. */
  max?: number
  onPin?: () => void
  onUnpin?: () => void
}

/** The components drawn as a chart under a caption, the only ones pinned one by one (D0 v144). */
export const CHARTS: ReadonlySet<string> = new Set([
  'bar_chart',
  'donut',
  'treemap',
  'line_chart',
  'timeline',
])

/** What a chart's caption carries for its pin: the action right of the title, the cap's line. */
function pinHead(pin: ChartPin, named: string, capId: string, locale: Locale) {
  const sr = (key: MessageKey) => (
    <span className="iv-sr">{fill(t(key, locale), { title: named })}</span>
  )
  if (pin.pinned) {
    return {
      action: (
        <>
          <span className="iv-view__pinned">
            <Icon name="check-circle" />
            {t('assistant.view.chart.pinned', locale)}
          </span>
          {pin.onUnpin && (
            <Button variant="tertiary" size="sm" onClick={pin.onUnpin}>
              {t('ui.view.unpin', locale)}
              {sr('assistant.view.chart.unpin.sr')}
            </Button>
          )}
        </>
      ),
    }
  }
  if (!pin.onPin) return {}
  const capped = pin.max !== undefined
  return {
    action: (
      <Button
        variant="tertiary"
        size="sm"
        icon="pin"
        busy={pin.pinning}
        disabled={capped}
        aria-describedby={capped ? capId : undefined}
        onClick={pin.onPin}
      >
        {t('assistant.view.chart.pin', locale)}
        {sr('assistant.view.chart.pin.sr')}
        {pin.pinning && <span className="iv-sr">{t('assistant.view.chart.busy', locale)}</span>}
      </Button>
    ),
    actionNote: capped ? (
      <p className="iv-chart__capnote" id={capId} role="status">
        {fill(t('assistant.view.chart.max', locale), { max: String(pin.max) })}
      </p>
    ) : undefined,
  }
}

const estimated = (view: View) =>
  view.components.some((c) => c.data.kind === 'series' && c.data.estimate)

function Component({
  component,
  part,
  pin,
  named,
  audience,
  locale,
}: {
  component: ViewComponent
  /** The id of its block, which « Voir plus » controls (D0 v143). */
  part: string
  /** Its own « Épingler », when it is a chart of a view of several (D0 v144). */
  pin?: ChartPin
  /** What it is called to assistive technologies: its title, or its view's. */
  named: string
  audience: Audience
  locale: Locale
}) {
  const id = useId()
  const title = component.title ?? ''
  const head = pin ? pinHead(pin, named, `${part}-cap`, locale) : {}
  // A chart with no title of its own (a pinned chart, whose title became its card's) is named by
  // its view's to assistive technologies, never by an empty caption.
  const caption = title || <span className="iv-sr">{named}</span>
  const d: Dataset =
    component.data.kind === 'series'
      ? { ...component.data, items: rankedLines(component.data.items) }
      : component.data
  const label = t('assistant.view.label', locale)
  const valueHeader = t('assistant.view.value', locale)
  const asOf = d.kind === 'series' && d.asOf ? formatDate(d.asOf, locale) : ''
  const [all, setAll] = useState(false)
  switch (d.kind) {
    case 'series': {
      const hidden = all ? 0 : Math.max(0, d.items.length - FIRST_LINES)
      // « Voir plus (n) », or « Voir moins » once every line is shown.
      const more =
        d.items.length > FIRST_LINES ? (
          <Button
            variant="tertiary"
            size="sm"
            aria-expanded={all}
            aria-controls={part}
            onClick={() => setAll(!all)}
          >
            {all
              ? t('assistant.view.less', locale)
              : fill(t('assistant.view.more', locale), { count: String(hidden) })}
          </Button>
        ) : null
      const line = (label: string, value: number) => ({
        label,
        value,
        display: `${d.estimate ? '≈ ' : ''}${formatValue(value, d.unit, locale)}`,
      })
      const shown = d.items
        .slice(0, all ? undefined : FIRST_LINES)
        .map((i) => line(i.label, i.value))
      // A donut or a treemap draws shares of the whole: the lines folded are one slice of their
      // own, « 15 autres », so that no share is of the first ten only.
      const rest = d.items.slice(shown.length)
      const parts =
        rest.length > 0
          ? [
              ...shown,
              line(
                fill(t('assistant.view.others', locale), { count: String(rest.length) }),
                rest.reduce((sum, i) => sum + i.value, 0),
              ),
            ]
          : shown
      const items = component.type === 'donut' || component.type === 'treemap' ? parts : shown
      if (component.type === 'donut') {
        const total = d.items.reduce((sum, i) => sum + i.value, 0)
        return (
          <>
            <ChartDonut
              id={id}
              title={caption}
              {...head}
              slices={items}
              center={{
                value: formatValue(total, d.unit, locale),
                sub: fill(t('assistant.view.count', locale), { count: String(d.items.length) }),
              }}
              asOf={asOf}
              labelHeader={label}
              valueHeader={valueHeader}
              locale={locale}
            />
            {more}
          </>
        )
      }
      if (component.type === 'treemap') {
        return (
          <>
            <ChartTreemap
              title={caption}
              {...head}
              label={title || label}
              items={items}
              asOf={asOf}
              labelHeader={label}
              locale={locale}
            />
            {more}
          </>
        )
      }
      return (
        <>
          <BarChart
            id={id}
            title={caption}
            {...head}
            bars={items}
            labelHeader={label}
            valueHeader={valueHeader}
            single
            locale={locale}
          />
          {more}
        </>
      )
    }
    case 'figures': {
      // Four values at most in the card (D0 v106); past four, a table under it holds the rest.
      const card = d.items.slice(0, 4)
      const rest = d.items.slice(4)
      const summary = (
        <SummaryCard
          id={id}
          label={title}
          values={card.map((i) => ({
            label: figure(i.label, locale),
            value: formatValue(i.value, i.unit, locale),
            meta: i.date ? formatDate(i.date, locale) : undefined,
          }))}
          wide
          small
          locale={locale}
        />
      )
      if (rest.length === 0) return summary
      return (
        <>
          {summary}
          <DataTable<(typeof rest)[number]>
            id={`${id}-more`}
            caption={title}
            hideCaption
            columns={[
              { key: 'label', header: label, cell: (i) => figure(i.label, locale) },
              {
                key: 'value',
                header: valueHeader,
                numeric: true,
                cell: (i) => formatValue(i.value, i.unit, locale),
              },
              // Each figure keeps its own date of value, as in the card (D0: never a figure
              // without its date); the column appears when one of them has a date.
              ...(rest.some((i) => i.date)
                ? [
                    {
                      key: 'date',
                      header: t('assistant.view.date', locale),
                      cell: (i: (typeof rest)[number]) =>
                        i.date ? formatDate(i.date, locale) : '',
                    },
                  ]
                : []),
            ]}
            rows={rest}
            rowKey={(i) => i.label}
            density="compact"
            locale={locale}
          />
        </>
      )
    }
    case 'stack':
      return (
        <StackedBars
          title={title}
          label={title || label}
          series={d.series.map((s, i) => ({
            name: s.label,
            colour: (['navy', 'blue', 'teal', 'amber', 'coral'] as const)[i % 5] ?? 'navy',
          }))}
          periods={d.categories.map((category, at) => ({
            label: category,
            values: d.series.map((s) => s.values[at] ?? 0),
          }))}
          format={(v) => formatValue(v, d.unit, locale)}
          locale={locale}
        />
      )
    case 'line': {
      const points = d.points
      const lastPoint = points.at(-1)
      return (
        <ChartLine
          title={title || d.label}
          {...head}
          series={[{ points, format: (v) => formatValue(v, d.unit, locale) }]}
          summary={d.label}
          asOf={lastPoint ? formatDate(lastPoint.date, locale) : ''}
          locale={locale}
        />
      )
    }
    case 'events': {
      const byYear = new Map<string, { call: number; dist: number }>()
      for (const e of d.items) {
        const year = e.date.slice(0, 4)
        const at = byYear.get(year) ?? { call: 0, dist: 0 }
        const amount = Math.abs(e.amount ?? 0)
        if (e.kind === 'distribution' || e.kind === 'redemption') at.dist += amount
        else if (e.kind === 'capital_call' || e.kind === 'subscription') at.call += amount
        byYear.set(year, at)
      }
      const periods = [...byYear]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([year, v]) => ({ label: year, call: v.call, dist: v.dist }))
      return (
        <ChartTimeline
          id={id}
          title={caption}
          {...head}
          periods={periods}
          asOf=""
          format={(v) => formatAmount(v, { locale, decimals: 0 })}
          headers={[
            t('assistant.view.period', locale),
            t('assistant.view.calls', locale),
            t('assistant.view.distributions', locale),
          ]}
          locale={locale}
        />
      )
    }
    case 'table':
      return (
        <DataTable<(string | number | null)[]>
          id={id}
          caption={title}
          // The view's title names the table: its caption is for assistive technology (D2 `PAR-70`).
          hideCaption
          columns={d.columns.map((column, at) => ({
            key: `${at}`,
            header: header(column, locale),
            numeric: d.rows.some((r) => typeof r[at] === 'number') && column !== 'page',
            cell: (row) => cellOf(row[at] ?? null, column, locale),
          }))}
          rows={d.rows}
          rowKey={(row) => JSON.stringify(row)}
          density="compact"
          locale={locale}
        />
      )
    case 'funds':
      return (
        <List>
          {d.items.map((f) => (
            <ListItem
              key={f.id}
              icon="portfolio"
              title={f.name}
              meta={f.code}
              href={
                audience === 'investor'
                  ? `/souscrire/fonds/${f.id}`
                  : audience === 'partner'
                    ? `/fonds/${f.id}`
                    : '/fonds'
              }
              linkAs={NextLink}
            />
          ))}
        </List>
      )
    case 'documents':
      return (
        <List>
          {d.items.map((doc) => (
            <ListItem
              key={doc.id}
              icon="document"
              title={doc.title}
              meta={doc.date ? formatDate(doc.date, locale) : undefined}
              href={audience === 'investor' ? `/documents/${doc.id}` : '/documents'}
              linkAs={NextLink}
            />
          ))}
        </List>
      )
  }
}

/** What a generated view's container takes beside its content: its actions and their states. */
export type ViewActions = Omit<
  ComponentProps<typeof ViewContainer>,
  'title' | 'meta' | 'children' | 'locale' | 'wide' | 'loading'
>

/**
 * One generated view in its container, its date and its sources in the foot; `lead` before them
 * (a home's « Épinglée depuis une réponse de Claire, … », D1 v241 and D2 v159).
 */
export function GeneratedView({
  view,
  sources,
  audience,
  lead,
  chartPin,
  locale,
  ...actions
}: {
  view: View
  /** The chips' words of the answer that drew it. */
  sources: string[]
  audience: Audience
  lead?: string
  /**
   * Each chart's own pin, by its place, in a view of several (D0 v144: one pins a chart, the
   * view's foot then pins nothing).
   */
  chartPin?: (index: number) => ChartPin | undefined
  locale: Locale
} & ViewActions) {
  const parts = useId()
  const date = asOfOf(view)
  const meta = [
    lead ?? null,
    estimated(view) ? t('assistant.view.estimate', locale) : null,
    date ? fill(t('assistant.view.asof', locale), { date: formatDate(date, locale) }) : null,
    sources.length > 0
      ? fill(t('assistant.view.sources', locale), { list: sources.join(', ') })
      : null,
    throughFunds(view) ? t('inv.fp.examples.r6', locale) : null,
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <ViewContainer title={view.title} meta={meta} wide locale={locale} {...actions}>
      {/* Its parts, side by side in a view pinned whole on a wide home (D0 v146). */}
      <div className="iv-view__parts">
        {view.components.map((component, i) => (
          // Each in its own block, apart from the next (the owner, 8 December 2026).
          // biome-ignore lint/suspicious/noArrayIndexKey: the components of one view, fixed
          <div key={i} id={`${parts}-p${i}`} className="iv-view__part">
            <Component
              component={component}
              part={`${parts}-p${i}`}
              pin={CHARTS.has(component.type) ? chartPin?.(i) : undefined}
              named={component.title ?? view.title}
              audience={audience}
              locale={locale}
            />
          </div>
        ))}
      </div>
    </ViewContainer>
  )
}

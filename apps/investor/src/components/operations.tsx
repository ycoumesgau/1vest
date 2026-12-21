'use client'

import type { Locale } from '@1vest/i18n'
import { AppTabsNav, Badge, DataTable, type TabMark } from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useEffect, useState } from 'react'
import { byYear, EXPORT_PATH, type OperationRow } from '@/lib/operations'

/**
 * The filters of INV-23 (D1 `Operations`): a form read by the server, sent again as soon as a
 * choice changes (no « Filtrer » button on the canvas); without a script, Enter sends it.
 */
export function FilterForm({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <form
      method="get"
      className={className}
      onChange={(event) => event.currentTarget.requestSubmit()}
    >
      {children}
    </form>
  )
}

/**
 * The banner of a failed export (D1 v221 `OperationsExportEchec`), which goes away once an
 * export is asked again (frames.md 6.112): a file that comes back leaves the page where it is,
 * so the banner and the address's `export=failed` are put away at the click. If that export
 * fails too, the route sends back to the list with the banner again.
 */
export function ExportFailed({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(true)
  useEffect(() => {
    const asked = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a')
      if (!link || new URL(link.href, location.href).pathname !== EXPORT_PATH) return
      setShown(false)
      const here = new URL(location.href)
      here.searchParams.delete('export')
      here.searchParams.delete('format')
      history.replaceState(history.state, '', `${here.pathname}${here.search}`)
    }
    document.addEventListener('click', asked)
    return () => document.removeEventListener('click', asked)
  }, [])
  return shown ? children : null
}

/** Portefeuille's tabs (D1 `Portefeuille`, `Operations`), the router's own links. */
export function PortfolioTabs({
  label,
  tabs,
  locale,
}: {
  label: string
  tabs: ({ href: string; label: string; said?: string; current?: boolean } & TabMark)[]
  locale: Locale
}) {
  return <AppTabsNav label={label} tabs={tabs} linkAs={NextLink} locale={locale} />
}

export type OperationsTexts = {
  caption: string
  cols: { date: string; fund: string; op: string; units: string; nav: string; amount: string }
}

const Op = ({ row }: { row: OperationRow }) => (
  <span className="inv-op">
    <span>
      {row.href ? (
        <NextLink className="iv-link iv-rowlink" href={row.href}>
          {row.label}
        </NextLink>
      ) : (
        row.label
      )}
      {row.sub && (
        <>
          <br />
          <span className="iv-t-caption iv-muted">{row.sub}</span>
        </>
      )}
    </span>
    <Badge tone={row.badge.tone}>{row.badge.label}</Badge>
  </span>
)

const Amount = ({ row }: { row: OperationRow }) =>
  row.amountLater ? (
    <span className="iv-muted">{row.amount}</span>
  ) : row.positive ? (
    <span className="iv-amount iv-amount--pos">{row.amount}</span>
  ) : (
    row.amount
  )

/** « Vos opérations » at the desk (D1 `Operations`): a table, each open order to its tracking. */
export function OperationsTable({
  rows,
  texts,
  locale,
}: {
  rows: OperationRow[]
  texts: OperationsTexts
  locale: Locale
}) {
  return (
    <DataTable<OperationRow>
      id="cap-ops"
      caption={texts.caption}
      hideCaption
      stack
      rowLink
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        { key: 'date', header: texts.cols.date, cell: (row) => row.date },
        {
          key: 'fund',
          header: texts.cols.fund,
          cell: (row) =>
            row.fundHref ? (
              <NextLink className="iv-link" href={row.fundHref}>
                {row.fund}
              </NextLink>
            ) : (
              row.fund
            ),
        },
        { key: 'op', header: texts.cols.op, cell: (row) => <Op row={row} /> },
        { key: 'units', header: texts.cols.units, numeric: true, cell: (row) => row.units },
        { key: 'nav', header: texts.cols.nav, numeric: true, cell: (row) => row.nav },
        {
          key: 'amount',
          header: texts.cols.amount,
          numeric: true,
          cell: (row) => <Amount row={row} />,
        },
      ]}
      locale={locale}
    />
  )
}

/**
 * « Vos opérations » on a phone (D1 `MOperations`): the rows by year, an open order a link to its
 * tracking with its chevron, a movement of the register a line with no link (the kit's EventRow
 * always draws one, so the list is written with its classes here).
 */
export function OperationsEvents({
  rows,
  labelledBy,
  locale,
}: {
  rows: OperationRow[]
  labelledBy: string
  locale: Locale
}) {
  const tag = locale === 'en' ? 'en-GB' : 'fr-FR'
  const part = (at: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { timeZone: 'Europe/Paris', ...options }).format(new Date(at))
  return (
    <ul className="iv-events" aria-labelledby={labelledBy}>
      {byYear(rows).map((group) => [
        <li key={`y-${group.year}`} className="iv-events__group">
          <h3>{group.year}</h3>
        </li>,
        ...group.rows.map((row) => (
          <li key={row.id}>
            <div className="iv-event">
              <time className="iv-event__date" dateTime={row.at.slice(0, 10)}>
                <b>{part(row.at, { day: 'numeric' })}</b>
                <span>
                  {part(row.at, { month: 'short' })}
                  <span className="iv-sr"> {part(row.at, { year: 'numeric' })}</span>
                </span>
              </time>
              <div className="iv-event__main">
                <span className="iv-event__kind">
                  {row.href ? (
                    <NextLink className="iv-event__link" href={row.href}>
                      {row.label}
                      <span className="iv-sr">{`, ${row.fund}, ${row.date}`}</span>
                    </NextLink>
                  ) : (
                    row.label
                  )}
                  <Badge tone={row.badge.tone}>{row.badge.label}</Badge>
                </span>
                <span className="iv-event__meta">
                  <span>{row.fund}</span>
                  {row.sub && (
                    <>
                      {' '}
                      <span className="iv-t-caption iv-muted">{row.sub}</span>
                    </>
                  )}
                </span>
              </div>
              <span className="iv-event__amount">
                <Amount row={row} />
                {row.amountSub && <small>{row.amountSub}</small>}
              </span>
              {row.href && (
                <span className="iv-event__go">
                  <span
                    className="iv-i"
                    style={{ '--i': 'var(--iv-icon-chevron-right)' } as React.CSSProperties}
                    aria-hidden="true"
                  />
                </span>
              )}
            </div>
          </li>
        )),
      ])}
    </ul>
  )
}

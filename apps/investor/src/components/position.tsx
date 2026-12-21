'use client'

import type { Locale } from '@1vest/i18n'
import { Badge, type BadgeTone, ChartLine, DataTable, formatAmount } from '@1vest/ui'
import NextLink from 'next/link'

/** The unit value through time (D1 `Position`), in euros, the axis from its lowest point. */
export function NavChart({
  title,
  note,
  points,
  currency,
  summary,
  asOf,
  locale,
}: {
  title: string
  note: string
  points: { date: string; value: number }[]
  currency: string
  summary: string
  asOf: string
  locale: Locale
}) {
  return (
    <ChartLine
      title={title}
      note={note}
      series={[{ points, format: (value) => formatAmount(value, { locale, currency }) }]}
      summary={summary}
      asOf={asOf}
      locale={locale}
    />
  )
}

export type OperationRow = {
  id: string
  /** ISO day: the phone's date. */
  at: string
  date: string
  label: string
  /** The order's tracking, for an order still on its way; a redemption request's INV-26. */
  href?: string
  /** A redemption request: its link takes the row (D1 v272 `PositionRachatsEtats`). */
  rowLink?: boolean
  /** Under the label: a request's reference and who asked it. */
  lines?: string[]
  /** The phone's line under the label: « Part A », a request's reference and who asked it. */
  meta?: string[]
  state: { label: string; tone?: BadgeTone }
  units: string
  /** Units not known yet, or estimated: the text is muted (« À la prise en compte de l'ordre »). */
  unitsLater?: boolean
  amount: string
  /** No amount yet, or none: muted (« Montant à confirmer », « — »). */
  amountMuted?: boolean
  /** Under the amount: « demandés », « à verser au plus tard le … », « versé le … ». */
  amountNote?: string
  /** The phone's amount, when it says more (« 8 000,00 € demandés »). */
  phoneAmount?: string
  /** The phone's line under the amount: « 331 parts », « à verser au plus tard le … ». */
  phoneNote?: string
}

const Muted = ({ on, children }: { on?: boolean; children: string }) =>
  on ? <span className="iv-muted">{children}</span> : children

/**
 * « Vos opérations » (D1 `Position`, v272 `PositionRachatsEtats`): newest first, the orders on
 * their way and her redemption requests among them.
 */
export function Operations({
  caption,
  note,
  rows,
  headers,
  locale,
}: {
  caption: string
  note: string
  rows: OperationRow[]
  headers: { date: string; op: string; state: string; units: string; amount: string }
  locale: Locale
}) {
  return (
    <DataTable<OperationRow>
      id="cap-ops"
      caption={caption}
      note={note}
      stack
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        { key: 'date', header: headers.date, cell: (row) => row.date },
        {
          key: 'op',
          header: headers.op,
          cell: (row) => {
            const label = row.href ? (
              <NextLink className={row.rowLink ? 'iv-link iv-rowlink' : 'iv-link'} href={row.href}>
                {row.label}
              </NextLink>
            ) : (
              row.label
            )
            return row.lines?.length ? (
              <span className="inv-pos-op">
                {label}
                {row.lines.map((line) => (
                  <span key={line} className="iv-t-footnote iv-muted">
                    {line}
                  </span>
                ))}
              </span>
            ) : (
              label
            )
          },
        },
        {
          key: 'state',
          header: headers.state,
          cell: (row) => <Badge tone={row.state.tone}>{row.state.label}</Badge>,
        },
        {
          key: 'units',
          header: headers.units,
          numeric: true,
          cell: (row) => <Muted on={row.unitsLater}>{row.units}</Muted>,
        },
        {
          key: 'amount',
          header: headers.amount,
          numeric: true,
          cell: (row) =>
            row.amountNote ? (
              <span className="inv-pos-amount">
                <Muted on={row.amountMuted}>{row.amount}</Muted>
                <span className="iv-t-footnote iv-muted">{row.amountNote}</span>
              </span>
            ) : (
              <Muted on={row.amountMuted}>{row.amount}</Muted>
            ),
        },
      ]}
      locale={locale}
    />
  )
}

/**
 * « Vos opérations » on a phone (D1 v272 `MPositionRachats`): `iv-event` rows, as INV-23's
 * (`MOperations`), with no year heading; a row with a link carries its chevron.
 */
export function OperationEvents({
  rows,
  fund,
  labelledBy,
  locale,
}: {
  rows: OperationRow[]
  /** Read by screen readers after a link's label: « , 1vest Capital Europe 3, 27 nov. 2026 ». */
  fund: string
  labelledBy: string
  locale: Locale
}) {
  const tag = locale === 'en' ? 'en-GB' : 'fr-FR'
  const part = (at: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { timeZone: 'Europe/Paris', ...options }).format(
      new Date(`${at}T12:00:00Z`),
    )
  return (
    <ul className="iv-events" aria-labelledby={labelledBy}>
      {rows.map((row) => (
        <li key={row.id}>
          <div className="iv-event">
            <time className="iv-event__date" dateTime={row.at}>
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
                    <span className="iv-sr">{`, ${fund}, ${part(row.at, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}`}</span>
                  </NextLink>
                ) : (
                  row.label
                )}
                <Badge tone={row.state.tone}>{row.state.label}</Badge>
              </span>
              {row.meta?.length ? (
                <span className="iv-event__meta">
                  {row.meta.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </span>
              ) : null}
            </div>
            <span className="iv-event__amount">
              <Muted on={row.amountMuted}>{row.phoneAmount ?? row.amount}</Muted>
              {row.phoneNote && <small>{row.phoneNote}</small>}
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
      ))}
    </ul>
  )
}

/** The distributions received from one fund, by date (D1 `Position`, its data state). */
export function Distributions({
  caption,
  rows,
  headers,
  locale,
}: {
  caption: string
  rows: { id: string; date: string; amount: string }[]
  headers: { date: string; amount: string }
  locale: Locale
}) {
  return (
    <DataTable
      id="cap-dist"
      caption={caption}
      hideCaption
      density="compact"
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        { key: 'date', header: headers.date, cell: (row) => row.date },
        { key: 'amount', header: headers.amount, numeric: true, cell: (row) => row.amount },
      ]}
      locale={locale}
    />
  )
}

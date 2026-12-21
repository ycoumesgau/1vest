import type { ReactNode } from 'react'
import { Button, ButtonLink } from '../app/actions'
import { type Column, DataTable } from '../app/content'
import type { BadgeTone } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'

// The retrocession statement of a firm for a quarter (D0 v47, root `iv-stmt` since v48).
// Server-safe: the firm's home and the back office may render it on the server.

export type StatementStage = 'issued' | 'invoice' | 'approved' | 'paid'

export type StatementLine = {
  key: string
  /** The client. */
  client: string
  /** Under the client: « Entrée le 21/08/2026 », when the right covers part of the quarter. */
  note?: string
  /** All already formatted: the average holding, the rate, the days of right, the amount. */
  base: string
  rate: string
  days: string
  amount: string
}

const stages: StatementStage[] = ['issued', 'invoice', 'approved', 'paid']

const stageTone: Record<StatementStage, BadgeTone> = {
  issued: 'info',
  invoice: 'info',
  approved: 'info',
  paid: 'success',
}

export type StatementTotals = {
  /** Before taxes. */
  net: string
  /** The statement's whole count of lines, when the screen shows one page of it. */
  lines?: number
  /** Left out for a firm under the VAT franchise; `gross` is all taxes included. */
  vat?: { rate: string; amount: string; gross: string }
}

/**
 * A long statement is paged (Pagination, under the table): its totals are the whole statement's,
 * so a paged statement gives its whole count of lines, never the page's.
 */
type StatementPages =
  | { pagination?: undefined; totals: StatementTotals }
  | { pagination: ReactNode; totals: StatementTotals & { lines: number } }

/** « PDF » or « Tableur »: a link to the file when it has an address, else a button. */
const download = (label: string, what: string, onClick?: () => void, href?: string) => {
  const name = (
    <>
      {label}
      <span className="iv-sr">{what}</span>
    </>
  )
  if (href)
    return (
      <ButtonLink variant="secondary" size="sm" icon="download" href={href} download>
        {name}
      </ButtonLink>
    )
  if (onClick)
    return (
      <Button variant="secondary" size="sm" icon="download" onClick={onClick}>
        {name}
      </Button>
    )
  return null
}

const badge = (tone: BadgeTone, label: string) => (
  <span className={cx('iv-badge', tone !== 'neutral' && `iv-badge--${tone}`)}>{label}</span>
)

/**
 * Statement (D0 v47 and v48): what 1vest owes a firm for a quarter, seen by the firm's head
 * (PAR-53, listed in PAR-52) and by the middle office (BO-84). The head: the title with the
 * state in words (a Badge), the period, the issue date and the number (the firm's name first in
 * the back office), « PDF » and « Tableur ». Then the four steps (an ordered list, the current one
 * `aria-current="step"`), the StatusBanner that says why a payment is held (`notice`, with the
 * firm's action), the lines by fund and unit (one `tbody` each, opened by its subtotal) in a
 * table edge to edge, the totals under it and outside it so that they stay in view on a phone,
 * and the actions. `held` turns the Badge to « En attente »; the stage stays where it is. A firm
 * under the VAT franchise has no VAT line, and its total reads « Total ». No line is edited on
 * the screen; the payment is simulated.
 */
export function Statement({
  id,
  period,
  stage,
  held,
  firm,
  from,
  to,
  issued,
  number,
  onPdf,
  onSheet,
  pdfHref,
  sheetHref,
  notice,
  groups,
  pagination,
  totals,
  actions,
  caption,
  whoHeader,
  heading,
  meta: metaLine,
  badge: state,
  level = 3,
  locale,
}: {
  id: string
  /** « 3e trimestre 2026 ». */
  period: string
  stage: StatementStage
  held?: boolean
  /** The back office's view: the firm's name opens the line under the title. */
  firm?: string
  from: string
  to: string
  issued: string
  /** « RET-2026-T3-014 », on the firm's side. */
  number?: string
  onPdf?: () => void
  onSheet?: () => void
  /** The files' addresses: a server page gives these, it cannot pass a handler. */
  pdfHref?: string
  sheetHref?: string
  /** A StatusBanner `warning`: why the payment is held, and the firm's action. */
  notice?: ReactNode
  /** `sub`: under the fund and unit, its base and rate (D2 v145 PAR-53). */
  groups: { key: string; label: string; sub?: string; subtotal: string; lines: StatementLine[] }[]
  /** The firm's reading (D2 v145 PAR-53) names the household and the subscriber too. */
  caption?: string
  whoHeader?: string
  /** Under the totals: one sentence, then the buttons of the stage (`iv-stmt__actions`). */
  actions?: { text: ReactNode; buttons?: ReactNode }
  /** 1 when the statement is its page's subject (D2 v145 PAR-53). */
  level?: 1 | 2 | 3 | 4
  /** The back office's title and line under it (D3 v143 BO-84: « Relevé du 3e trimestre 2026 »). */
  heading?: string
  meta?: string
  /** A state the four steps do not name (D3 BO-84: « En attente d'une seconde approbation »). */
  badge?: { tone: BadgeTone; label: string }
} & StatementPages &
  WithLocale) {
  const Heading = (['h1', 'h2', 'h3', 'h4'] as const)[level - 1] ?? 'h3'
  const reached = stages.indexOf(stage)
  const count = totals.lines ?? groups.reduce((n, group) => n + group.lines.length, 0)
  // French says « 0 ligne », English "0 lines".
  const one = count === 1 || (count === 0 && locale !== 'en')
  const period_ = fill(tx(firm ? 'ui.stmt.period.after' : 'ui.stmt.period', locale), { from, to })
  const meta = [
    firm,
    period_,
    fill(tx('ui.stmt.issued', locale), { date: issued }),
    number && fill(tx('ui.stmt.number', locale), { number }),
  ].filter(Boolean)
  const columns: Column<StatementLine>[] = [
    {
      key: 'client',
      header: whoHeader ?? tx('ui.stmt.col.who', locale),
      cell: (line) => line.client,
      sub: (line) => line.note,
    },
    { key: 'base', header: tx('ui.stmt.col.base', locale), cell: (l) => l.base, numeric: true },
    { key: 'rate', header: tx('ui.stmt.col.rate', locale), cell: (l) => l.rate, numeric: true },
    { key: 'days', header: tx('ui.stmt.col.days', locale), cell: (l) => l.days, numeric: true },
    {
      key: 'amount',
      header: tx('ui.stmt.col.amount', locale),
      cell: (l) => l.amount,
      numeric: true,
    },
  ]
  return (
    <section className="iv-stmt" aria-labelledby={id}>
      <div className="iv-stmt__head">
        <div>
          <Heading className="iv-stmt__title" id={id}>
            {heading ?? fill(tx('ui.stmt.title', locale), { period })}
            {state
              ? badge(state.tone, state.label)
              : held
                ? badge('warning', tx('ui.stmt.held', locale))
                : badge(stageTone[stage], tx(`ui.stmt.stage.${stage}`, locale))}
          </Heading>
          <p className="iv-stmt__meta">{metaLine ?? meta.join(' · ')}</p>
        </div>
        {(onPdf || onSheet || pdfHref || sheetHref) && (
          <div className="iv-stmt__downloads">
            {download(tx('ui.stmt.pdf', locale), tx('ui.stmt.pdf.what', locale), onPdf, pdfHref)}
            {download(
              tx('ui.stmt.sheet', locale),
              tx('ui.stmt.sheet.what', locale),
              onSheet,
              sheetHref,
            )}
          </div>
        )}
      </div>
      <ol className="iv-stmt__steps" aria-label={tx('ui.stmt.steps', locale)}>
        {stages.map((step, i) => (
          <li
            key={step}
            className={cx(i <= reached && 'is-done', i === reached && 'is-current') || undefined}
            aria-current={i === reached ? 'step' : undefined}
          >
            {i <= reached && <Icon name="check-circle" />}
            {i <= reached && (
              <span className="iv-sr">
                {tx(i === reached ? 'ui.stmt.state' : 'ui.pay.done', locale)}
              </span>
            )}
            {tx(`ui.stmt.stage.${step}`, locale)}
          </li>
        ))}
      </ol>
      {notice}
      <DataTable
        id={`${id}-t`}
        caption={caption ?? tx('ui.stmt.caption', locale)}
        hideCaption
        wrap="iv-stmt__table"
        columns={columns}
        rows={[]}
        groups={groups.map((group) => ({
          key: group.key,
          label: group.sub ? (
            <>
              {group.label}
              <small>{group.sub}</small>
            </>
          ) : (
            group.label
          ),
          subtotal: group.subtotal,
          rows: group.lines,
        }))}
        rowKey={(line) => line.key}
        rowHead
        locale={locale}
      />
      {pagination}
      <dl className="iv-stmt__totals">
        <div className={totals.vat ? undefined : 'is-total'}>
          <dt>
            {totals.vat
              ? fill(tx(one ? 'ui.stmt.net.one' : 'ui.stmt.net', locale), { n: count })
              : tx('ui.stmt.total', locale)}
          </dt>
          <dd>{totals.net}</dd>
        </div>
        {totals.vat && (
          <>
            <div>
              <dt>{fill(tx('ui.stmt.vat', locale), { rate: totals.vat.rate })}</dt>
              <dd>{totals.vat.amount}</dd>
            </div>
            <div className="is-total">
              <dt>{tx('ui.stmt.gross', locale)}</dt>
              <dd>{totals.vat.gross}</dd>
            </div>
          </>
        )}
      </dl>
      {actions && (
        <div className="iv-stmt__actions">
          <p>{actions.text}</p>
          {actions.buttons}
        </div>
      )}
    </section>
  )
}

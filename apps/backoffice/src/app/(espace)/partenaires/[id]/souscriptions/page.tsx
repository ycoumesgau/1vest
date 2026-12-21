import { Badge, EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import { allSubscriptions, firms, type Subscription } from '../../../../../lib/core'
import {
  closedLine,
  type FirmIssued,
  firmOrders,
  pageLines,
  readsIssued,
  unitsAt,
} from '../../../../../lib/firms'
import { type Words, words } from '../../../../../lib/say'
import { ViewSwitch } from '../../../_parts/client'
import { one, type Query } from '../../../_parts/frame'
import { lineOf, SubscriptionRow, withGate } from '../../../souscriptions/rows'
import { FirmRecord, refused, tabHref } from '../record'

export const dynamic = 'force-dynamic'

const PER_PAGE = 20

/** The segments of « Statut des souscriptions », as the address names them. */
const SEGMENTS = ['cours', 'emises', 'closes', 'toutes'] as const
type Segment = (typeof SEGMENTS)[number]
const SEGMENT_WORD: Record<Segment, string> = {
  cours: 'open',
  emises: 'issued',
  closes: 'ended',
  toutes: 'all',
}

/** « Voir les plus anciennes », « Voir les plus récentes »: the same segment, a page further. */
function Pages({
  href,
  segment,
  page,
  pages,
  total,
  w,
}: {
  href: string
  segment: Segment
  page: number
  pages: number
  total: number
  w: Words
}) {
  if (pages <= 1) return null
  const at = (n: number) => `${href}?statut=${segment}&page=${n}`
  // D3 v179, 22: the lines shown out of all, then the pages before and after.
  return (
    <div className="bo-pager">
      <p className="iv-muted">{w.say('bo.firm.subs.lines', pageLines(page, total, PER_PAGE))}</p>
      <div className="bo-row bo51s-pages">
        {page > 1 && (
          <Link className="iv-link" href={at(page - 1)}>
            {w.say('bo.firm.subs.newer')}
          </Link>
        )}
        {page < pages && (
          <Link className="iv-link" href={at(page + 1)}>
            {w.say('bo.firm.subs.older')}
          </Link>
        )}
      </div>
    </div>
  )
}

/** « Parts émises » (D3 v176 `BO-51-onglets-etats`, 9): the units issued, the latest first. */
function Issued({ list, w }: { list: FirmIssued[]; w: Words }) {
  const { say } = w
  const labels = [
    say('bo.firm.subs.col.holder'),
    say('bo.subs.col.fund'),
    say('bo.subs.col.amount'),
    say('bo.subs.col.status'),
  ]
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    <div
      className="iv-datatable-wrap"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
      tabIndex={0}
      role="region"
      aria-labelledby="bo51e"
    >
      <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo51-stack">
        <caption id="bo51e">
          {say('bo.firm.subs.caption.issued')}
          <small>{say('bo.firm.subs.issued.text')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{labels[0]}</th>
            <th scope="col">{labels[1]}</th>
            <th scope="col" className="is-num bo51e-amount">
              {labels[2]}
            </th>
            <th scope="col" className="bo51e-status">
              {labels[3]}
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((i) => (
            <tr key={i.subscriptionId}>
              <td data-label={labels[0]}>
                <b>{i.holder.name}</b>
              </td>
              <td data-label={labels[1]}>
                {i.fund.shortName ?? i.fund.name}
                <span className="bo-sub">{say('bo.firm.rates.class', { code: i.classCode })}</span>
              </td>
              <td className="is-num" data-label={labels[2]}>
                {w.money(i.amount, i.currency)}
                {unitsAt(i, w) && <span className="bo-sub">{unitsAt(i, w)}</span>}
              </td>
              <td data-label={labels[3]}>
                <Badge tone="success">{say('bo.firm.subs.issued.badge')}</Badge>
                <span className="bo-sub">
                  {say('bo.firm.subs.issued.on', { date: w.date(i.issuedOn) })}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** « En cours », « Refusées ou annulées », « Toutes »: rows as in BO-20, the adviser under each. */
async function Orders({
  list,
  total,
  segment,
  issued,
  w,
}: {
  list: Subscription[]
  total: number
  segment: Exclude<Segment, 'emises'>
  /** « Toutes »: the units issued, for their day and amount (D3 v179, 20). */
  issued: FirmIssued[]
  w: Words
}) {
  const { say } = w
  const lines = await Promise.all((await Promise.all(list.map(lineOf))).map(withGate))
  const labels = [
    say('bo.subs.col.holder'),
    say('bo.subs.col.fund'),
    say('bo.subs.col.amount'),
    say('bo.subs.col.status'),
    say('bo.subs.col.owner'),
    say('bo.subs.col.gates'),
  ]
  const now = new Date().toISOString()
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    <div
      className="iv-datatable-wrap"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
      tabIndex={0}
      role="region"
      aria-labelledby="bo51s"
    >
      <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo51-stack">
        <caption id="bo51s">
          {say(`bo.firm.subs.caption.${SEGMENT_WORD[segment]}`)}
          <small>
            {segment === 'toutes'
              ? say('bo.firm.subs.all.text', { date: w.date(now), time: w.time(now) })
              : say(segment === 'closes' ? 'bo.firm.subs.ended.text' : 'bo.firm.subs.text', {
                  count: say(total === 1 ? 'bo.firm.subs.count.one' : 'bo.firm.subs.count.many', {
                    n: total,
                  }),
                  date: w.date(now),
                  time: w.time(now),
                })}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col" className="bo51s-holder">
              {labels[0]}
            </th>
            <th scope="col">{labels[1]}</th>
            <th scope="col" className="is-num bo51s-amount">
              {labels[2]}
            </th>
            <th scope="col">{labels[3]}</th>
            <th scope="col">{labels[4]}</th>
            <th scope="col">{labels[5]}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <SubscriptionRow
              key={l.s.id}
              l={l}
              who={l.adviser}
              w={w}
              labels={labels}
              closed={closedLine(l.s, issued, w)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * BO-51 « Souscriptions » (D3 v176 `BO-51-souscriptions`): the firm's orders by status, as BO-20
 * lists them (`allSubscriptions`, kept to the firm), the latest first; « Parts émises » with the
 * units and NAV of their issue. A client's direct order is never the firm's.
 */
export default async function FirmSubscriptions({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say } = w
  const segment = SEGMENTS.find((s) => s === one(query.statut)) ?? 'cours'
  const [read, all, issued] = await Promise.all([
    firms.one(id),
    allSubscriptions(),
    readsIssued(segment) ? firms.issued(id) : null,
  ])
  refused(read.status)
  if (issued) refused(issued.status)
  const ok = read.status === 200 && all !== null && (!issued || issued.status === 200)
  const { mine, open, ended } = firmOrders(all ?? [], id)
  const shown = segment === 'cours' ? open : segment === 'closes' ? ended : mine
  const items = segment === 'emises' && issued?.status === 200 ? issued.body : shown
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(one(query.page))) || 1))
  const from = (page - 1) * PER_PAGE
  const href = tabHref(id, 'subscriptions')
  return (
    <FirmRecord
      id={id}
      firm={read.status === 200 ? read.body : null}
      tab="subscriptions"
      readable={ok}
      down={say('bo.firm.subs.unavailable')}
      query={query}
      w={w}
    >
      <div className="bo-head">
        <ViewSwitch
          label={say('bo.firm.subs.segments')}
          name="statut"
          value={segment}
          options={SEGMENTS.map((value) => ({
            value,
            label: say(`bo.firm.subs.${SEGMENT_WORD[value]}`),
            ...(value === 'cours' && open.length > 0 ? { count: open.length } : {}),
          }))}
        />
      </div>
      {items.length === 0 ? (
        <EmptyState icon="document" title={say(`bo.firm.subs.empty.${SEGMENT_WORD[segment]}`)} box>
          {say(`bo.firm.subs.empty.${SEGMENT_WORD[segment]}.text`)}
        </EmptyState>
      ) : segment === 'emises' && issued?.status === 200 ? (
        <Issued list={issued.body.slice(from, from + PER_PAGE)} w={w} />
      ) : (
        <Orders
          list={shown.slice(from, from + PER_PAGE)}
          total={shown.length}
          segment={segment === 'emises' ? 'toutes' : segment}
          issued={issued?.status === 200 ? issued.body : []}
          w={w}
        />
      )}
      <Pages href={href} segment={segment} page={page} pages={pages} total={items.length} w={w} />
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.firm.subs.note')}</span>
      </p>
    </FirmRecord>
  )
}

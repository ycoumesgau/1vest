import { Badge, formatAmount, formatNumber, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { DocumentRow, InvestorFile } from '../../../../lib/core'
import { clientSince, fromHistory, openOrders, paidIn } from '../../../../lib/holders'
import type { HolderOrder, PositionLine, Positions } from '../../../../lib/records'
import type { Words } from '../../../../lib/say'
import { seenByFirm } from '../../../../lib/seen-by-firm'
import { ownerOf, statusTone } from '../../../../lib/states'
import { Region } from '../../_parts/region'

/**
 * The tabs of BO-31 that D3 v94 adds (`BO-31-synthese`, `BO-31-positions`,
 * `BO-31-souscriptions`, `BO-31-documents`), on the reads `core` already serves: the holder's
 * positions, orders and documents. What has no source yet (the tab « Accès », the coming events,
 * the changes off the normal path) is issue #215.
 */

const units = (p: PositionLine, w: Words) =>
  formatNumber(Math.floor(p.unitsScaled / 10 ** p.shareClass.unitDecimals), w.locale, 0)

const navWords = (p: PositionLine, w: Words) =>
  p.nav
    ? w.say('bo.rec.pos.nav', {
        value: formatAmount(Number(p.nav.value), {
          locale: w.locale,
          currency: p.currency,
          decimals: 2,
        }),
        date: w.date(p.nav.date),
      })
    : ''

/** « signée le … » inside a line joined by « · » (D3 v226 `BO-33-entite-onglets-390` 1). */
const lowerFirst = (text: string, locale: string) =>
  text.charAt(0).toLocaleLowerCase(locale) + text.slice(1)

const classWords = (code: string | null | undefined, w: Words) =>
  code ? w.say('bo.rec.class', { class: code }) : ''

/** « Positions »: each fund held at its last published NAV, and the totals. */
export function PositionsTab({
  read,
  orders,
  w,
  phone = false,
}: {
  read: Positions | null
  orders: HolderOrder[]
  w: Words
  /** BO-33 at 390 px (D3 v226 `BO-33-entite-onglets-390` 2): a card per position under 600 px. */
  phone?: boolean
}) {
  const { say } = w
  const held = (read?.positions ?? []).filter((p) => p.unitsScaled > 0)
  const open = openOrders(orders)
  const dash = say('bo.rec.dash')
  return (
    <>
      <Region cls={`iv-datatable-wrap${phone ? ' bo33-wide' : ''}`} by="bo31p-cap">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo31p-cap">
            {say('bo.rec.tab.positions')}
            <small>
              {say(held.length === 1 ? 'bo.rec.pos.lead.one' : 'bo.rec.pos.lead', {
                n: held.length,
              })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.rec.pos.col.fund')}</th>
              <th scope="col" className="is-num" style={{ width: 72 }}>
                {say('bo.rec.pos.col.units')}
              </th>
              <th scope="col" className="is-num" style={{ width: 132, whiteSpace: 'normal' }}>
                {say('bo.rec.pos.col.paid')}
              </th>
              <th scope="col" className="is-num" style={{ width: 112, whiteSpace: 'normal' }}>
                {say('bo.rec.pos.col.distributed')}
              </th>
              <th scope="col" className="is-num" style={{ width: 200 }}>
                {say('bo.rec.pos.col.value')}
              </th>
            </tr>
          </thead>
          <tbody>
            {read === null && (
              <tr>
                <td colSpan={5}>{say('bo.rec.pos.unavailable')}</td>
              </tr>
            )}
            {read !== null && held.length === 0 && (
              <tr>
                <td colSpan={5}>{say('bo.rec.pos.none')}</td>
              </tr>
            )}
            {held.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.fund.name}
                  <small>
                    {[
                      classWords(p.shareClass.code, w),
                      p.firstInvestedOn &&
                        say('bo.rec.pos.since', { date: w.date(p.firstInvestedOn) }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </td>
                <td className="is-num">{units(p, w)}</td>
                <td className="is-num">{w.money(p.paidIn, p.currency)}</td>
                <td className="is-num">
                  {p.distributed > 0 ? w.money(p.distributed, p.currency) : dash}
                </td>
                <td className="is-num">
                  {w.money(p.value, p.currency)}
                  {p.nav && <small>{navWords(p, w)}</small>}
                </td>
              </tr>
            ))}
          </tbody>
          {read && held.length > 0 && (
            <tfoot>
              <tr>
                <th scope="row">{say('bo.rec.pos.total')}</th>
                <td />
                <td className="is-num">{w.money(read.totals.paidIn, read.totals.currency)}</td>
                <td className="is-num">
                  {read.totals.distributed > 0
                    ? w.money(read.totals.distributed, read.totals.currency)
                    : dash}
                </td>
                <td className="is-num">{w.money(read.totals.value, read.totals.currency)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </Region>
      {phone && (
        <div className="bo33-phone">
          {read === null && <p className="bo-sub">{say('bo.rec.pos.unavailable')}</p>}
          {read !== null && held.length === 0 && <p className="bo-sub">{say('bo.rec.pos.none')}</p>}
          {held.map((p) => (
            <div key={p.id} className="iv-box">
              <dl className="iv-kv iv-kv--stacked">
                <dt>{say('bo.rec.pos.col.fund')}</dt>
                <dd>
                  {p.fund.name}
                  {p.shareClass.code && <small>{classWords(p.shareClass.code, w)}</small>}
                </dd>
                <dt>{say('bo.rec.pos.col.units')}</dt>
                <dd>{units(p, w)}</dd>
                <dt>{say('bo.rec.pos.col.paid')}</dt>
                <dd>{w.money(p.paidIn, p.currency)}</dd>
                <dt>{say('bo.rec.pos.col.distributed')}</dt>
                <dd>{p.distributed > 0 ? w.money(p.distributed, p.currency) : dash}</dd>
                <dt>{say('bo.rec.pos.col.value')}</dt>
                <dd>
                  {w.money(p.value, p.currency)}
                  {p.nav && <small>{navWords(p, w)}</small>}
                </dd>
              </dl>
            </div>
          ))}
        </div>
      )}
      {open.map((s) => (
        <p key={s.id} className="iv-note">
          <Icon name="info" />
          <span>
            {say('bo.rec.pos.open', {
              fund: s.fund?.name ?? '',
              class: s.shareClass?.code ?? '',
              amount: w.money(s.amount, s.currency, 0),
            })}
          </span>
        </p>
      ))}
    </>
  )
}

/** « Souscriptions »: the orders under way first, then those ended, latest first. */
export function OrdersTab({
  orders,
  w,
  firm,
  phone = false,
}: {
  orders: HolderOrder[] | null
  w: Words
  firm: string | null
  /** BO-33 at 390 px (D3 v226 `BO-33-entite-onglets-390` 1): one line per order under 600 px. */
  phone?: boolean
}) {
  const { say } = w
  const list = orders ?? []
  const open = openOrders(list)
  const ended = list.filter((s) => s.status !== 'draft' && !open.includes(s))
  const shown = [...open, ...ended]
  const lead = [
    `${[
      open.length > 0 && say('bo.rec.subs.open', { n: open.length }),
      say(ended.length === 1 ? 'bo.rec.subs.ended.one' : 'bo.rec.subs.ended', { n: ended.length }),
    ]
      .filter(Boolean)
      .join(', ')}.`,
    // The firm advises the orders it placed; a direct order of the same holder stays hers alone.
    firm &&
      shown.length > 0 &&
      shown.every((s) => s.channel === 'advised') &&
      say('bo.rec.subs.firm', { firm }),
    ended.some(fromHistory) && say('bo.rec.subs.history'),
  ]
    .filter(Boolean)
    .join(' ')
  const dateOf = (s: HolderOrder) =>
    fromHistory(s) || !s.signedAt
      ? say('bo.rec.subs.on', { date: w.date(s.signedAt ?? s.createdAt) })
      : say('bo.rec.subs.signed', { date: w.date(s.signedAt) })
  const amountOf = (s: HolderOrder) =>
    w.money(s.status === 'units_issued' ? paidIn(s) : s.amount, s.currency)
  return (
    <>
      {phone && (
        <div className="bo33-phone">
          {orders === null && <p className="bo-sub">{say('bo.rec.subs.unavailable')}</p>}
          {orders !== null && shown.length === 0 && (
            <p className="bo-sub">{say('bo.rec.subs.none')}</p>
          )}
          {shown.length > 0 && (
            <div className="iv-box">
              <ul className="iv-list" aria-label={say('bo.rec.tab.souscriptions')}>
                {shown.map((s) => {
                  const meta = [
                    s.fund?.name,
                    amountOf(s),
                    say(`status.backoffice.${s.status}`),
                    lowerFirst(dateOf(s), w.locale),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const inner = (
                    <>
                      <span className="iv-listitem__lead">
                        <Icon name="document" />
                      </span>
                      <span className="iv-listitem__text">
                        <span className="iv-listitem__title">
                          {fromHistory(s) ? (
                            say('bo.rec.subs.history.ref')
                          ) : (
                            <Link className="iv-link" href={`/souscriptions/${s.id}`}>
                              <span className="iv-nowrap">{s.reference}</span>
                            </Link>
                          )}
                        </span>
                        <span className="iv-listitem__meta">{meta}</span>
                      </span>
                    </>
                  )
                  return (
                    <li key={s.id}>
                      <div className="iv-listitem">{inner}</div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      <Region cls={`iv-datatable-wrap${phone ? ' bo33-wide' : ''}`} by="bo31s-cap">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo31s-cap">
            {say('bo.rec.tab.souscriptions')}
            <small>{lead}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 188 }}>
                {say('bo.rec.subs.col.ref')}
              </th>
              <th scope="col">{say('bo.rec.pos.col.fund')}</th>
              <th scope="col" className="is-num" style={{ width: 150 }}>
                {say('bo.rec.subs.col.amount')}
              </th>
              <th scope="col" style={{ width: 136 }}>
                {say('bo.rec.col.status')}
              </th>
              <th scope="col" style={{ width: 196 }}>
                {say('bo.rec.subs.col.date')}
              </th>
            </tr>
          </thead>
          <tbody>
            {orders === null && (
              <tr>
                <td colSpan={5}>{say('bo.rec.subs.unavailable')}</td>
              </tr>
            )}
            {orders !== null && shown.length === 0 && (
              <tr>
                <td colSpan={5}>{say('bo.rec.subs.none')}</td>
              </tr>
            )}
            {shown.map((s) => {
              const past = fromHistory(s)
              const done = s.status === 'units_issued'
              return (
                <tr key={s.id}>
                  <td>
                    {past ? (
                      say('bo.rec.subs.history.ref')
                    ) : (
                      <Link className="iv-link" href={`/souscriptions/${s.id}`}>
                        <span className="iv-nowrap">{s.reference}</span>
                      </Link>
                    )}
                  </td>
                  <td>
                    {s.fund?.name ?? ''}
                    {s.shareClass?.code && <small>{classWords(s.shareClass.code, w)}</small>}
                  </td>
                  <td className="is-num">
                    {amountOf(s)}
                    <small>{say(done ? 'bo.rec.subs.paid' : 'bo.rec.subs.asked')}</small>
                  </td>
                  <td>
                    <Badge tone={statusTone(s.status)}>
                      {say(`status.backoffice.${s.status}`)}
                    </Badge>
                  </td>
                  <td>{dateOf(s)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
    </>
  )
}

/** « Documents »: the holder's own documents, latest first, found by their title. */
export function DocumentsTab({
  docs,
  orders,
  w,
  q,
  base,
  advised,
  whose,
  phone = false,
}: {
  /** BO-33 at 390 px (D3 v226 `BO-33-entite-onglets-390` 3): one line per document. */
  phone?: boolean
  /** Whose documents the caption names: « de la cliente », « du client », « du porteur ». */
  whose: 'f' | 'm' | 'holder'
  docs: DocumentRow[] | null
  orders: HolderOrder[]
  w: Words
  q: string
  base: string
  advised: boolean
}) {
  const { say } = w
  const all = docs ?? []
  const needle = q.trim().toLocaleLowerCase(w.locale)
  const shown = needle
    ? all.filter((d) =>
        [d.title, say(`bo.docs.category.${d.category}`)].some((t) =>
          t.toLocaleLowerCase(w.locale).includes(needle),
        ),
      )
    : all
  const ref = new Map(orders.map((s) => [s.id, s]))
  return (
    <>
      <div className="bo-actions bo-actions--nowrap">
        <form method="get" action={base} className="iv-field bo-headsearch">
          <input type="hidden" name="onglet" value="documents" />
          <label className="iv-sr" htmlFor="bo31d-q">
            {say('bo.rec.docs.search')}
          </label>
          <div className="iv-input iv-input--search">
            <Icon name="search" size="sm" />
            <input
              id="bo31d-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder={say('bo.rec.docs.search')}
            />
          </div>
        </form>
      </div>
      {phone && (
        <div className="bo33-phone">
          {docs === null && <p className="bo-sub">{say('bo.rec.docs.unavailable')}</p>}
          {docs !== null && shown.length === 0 && (
            <p className="bo-sub">{say(needle ? 'bo.rec.docs.nomatch' : 'bo.docs.none')}</p>
          )}
          {shown.length > 0 && (
            <div className="iv-box">
              <ul className="iv-list" aria-label={say('bo.rec.docs.title')}>
                {shown.map((d) => {
                  const order = d.subscriptionId ? ref.get(d.subscriptionId) : undefined
                  return (
                    <li key={d.id}>
                      <a className="iv-listitem" href={`/piece/${d.id}`}>
                        <span className="iv-listitem__lead">
                          <Icon name="document" />
                        </span>
                        <span className="iv-listitem__text">
                          <span className="iv-listitem__title">{d.title}</span>
                          <span className="iv-listitem__meta">
                            {[
                              order?.reference,
                              w.date(d.publishedAt),
                              say(`bo.rec.docs.source.${d.source}`) || d.source,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}
      <Region cls={`iv-datatable-wrap${phone ? ' bo33-wide' : ''}`} by="bo31d-cap">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo31d-cap">
            {say(whose === 'holder' ? 'bo.rec.docs.title' : `bo.rec.docs.title.${whose}`)}
            <small>
              {say(shown.length === 1 ? 'bo.rec.docs.lead.one' : 'bo.rec.docs.lead', {
                n: shown.length,
              })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.docs.col.title')}</th>
              <th scope="col" style={{ width: 156 }}>
                {say('bo.rec.docs.col.category')}
              </th>
              <th scope="col" style={{ width: 112 }}>
                {say('bo.docs.col.date')}
              </th>
              <th scope="col" style={{ width: 330 }}>
                {say('bo.rec.col.source')}
              </th>
              <th scope="col" style={{ width: 156 }}>
                {say('bo.rec.docs.col.seen')}
              </th>
            </tr>
          </thead>
          <tbody>
            {docs === null && (
              <tr>
                <td colSpan={5}>{say('bo.rec.docs.unavailable')}</td>
              </tr>
            )}
            {docs !== null && shown.length === 0 && (
              <tr>
                <td colSpan={5}>{say(needle ? 'bo.rec.docs.nomatch' : 'bo.docs.none')}</td>
              </tr>
            )}
            {shown.map((d) => {
              const order = d.subscriptionId ? ref.get(d.subscriptionId) : undefined
              return (
                <tr key={d.id}>
                  <td>
                    <a aria-haspopup="dialog" className="iv-link" href={`/piece/${d.id}`}>
                      {d.title}
                    </a>
                    {order && (
                      <small>
                        {[order.fund?.name, order.reference].filter(Boolean).join(', ')}
                      </small>
                    )}
                  </td>
                  <td>
                    {say(`bo.rec.docs.cat.${d.category}`) ||
                      say(`bo.rec.docs.class.${d.class}`) ||
                      d.class}
                  </td>
                  <td className="iv-nowrap">{w.date(d.publishedAt)}</td>
                  <td>{say(`bo.rec.docs.source.${d.source}`) || d.source}</td>
                  <td>
                    {say(
                      seenByFirm(d, advised, orders)
                        ? 'bo.rec.docs.seen.firm'
                        : 'bo.rec.docs.seen.holder',
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
    </>
  )
}

/** « Synthèse »: what is under way, and the portfolio at a glance. */
export function SummaryTab({
  orders,
  read,
  file,
  review,
  w,
  she,
  base,
}: {
  she: boolean
  base: string
  orders: HolderOrder[]
  read: Positions | null
  file: InvestorFile | null
  /** Who holds the file's review, as the side box says it; null when none is under way. */
  review: string | null
  w: Words
}) {
  const { say } = w
  const open = openOrders(orders)
  const since = clientSince(read?.positions ?? [])
  return (
    <div className="bo-stack">
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.rec.syn.open')}</h2>
        </div>
        {open.length === 0 && !review ? (
          <p>{say('bo.rec.syn.open.none')}</p>
        ) : (
          <ul className="iv-list" aria-label={say('bo.rec.syn.open.label')}>
            {open.map((s) => {
              const owner = ownerOf(s, w)
              return (
                <li key={s.id}>
                  <Link className="iv-listitem" href={`/souscriptions/${s.id}`}>
                    <span className="iv-listitem__lead">
                      <Icon name="document" />
                    </span>
                    <span className="iv-listitem__text">
                      <span className="iv-listitem__title">
                        {say('bo.rec.syn.sub')} <span className="iv-nowrap">{s.reference}</span>
                      </span>
                      <span className="iv-listitem__meta">
                        {[
                          [s.fund?.shortName ?? s.fund?.name, classWords(s.shareClass?.code, w)]
                            .filter(Boolean)
                            .join(', '),
                          w.money(s.amount, s.currency, 0),
                          owner.owner === 'me'
                            ? say('bo.rec.syn.yours')
                            : owner.owner === 'other'
                              ? owner.label
                              : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="iv-listitem__trail">
                      <Badge tone={statusTone(s.status)}>
                        {say(`status.backoffice.${s.status}`)}
                      </Badge>
                    </span>
                  </Link>
                </li>
              )
            })}
            {review && file && (
              <li>
                <div className="iv-listitem">
                  <span className="iv-listitem__lead">
                    <Icon name="shield-check" />
                  </span>
                  <span className="iv-listitem__text">
                    <span className="iv-listitem__title">{say('bo.rec.syn.review')}</span>
                    <span className="iv-listitem__meta">{review}</span>
                  </span>
                  <span className="iv-listitem__trail">
                    <Badge tone="info">{say(`bo.inv.file.${file.status}`)}</Badge>
                  </span>
                </div>
              </li>
            )}
          </ul>
        )}
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.rec.syn.portfolio')}</h2>
          {read && read.positions.length > 0 && (
            <Link className="iv-link" href={`${base}?onglet=positions`}>
              {say('bo.rec.syn.positions')}
            </Link>
          )}
        </div>
        {!read || read.positions.length === 0 ? (
          <p>{say(read ? 'bo.rec.pos.none' : 'bo.rec.pos.unavailable')}</p>
        ) : (
          <>
            <dl className="iv-kv">
              <dt>{say('bo.rec.pos.col.value')}</dt>
              <dd>
                {w.money(read.totals.value, read.totals.currency)}
                <span className="bo-sub">
                  {say(read.totals.funds === 1 ? 'bo.rec.syn.value.one' : 'bo.rec.syn.value', {
                    n: read.totals.funds,
                  })}
                </span>
              </dd>
              <dt>{say('bo.rec.syn.paid')}</dt>
              <dd>
                {w.money(read.totals.paidIn, read.totals.currency)}
                <span className="bo-sub">{say('bo.rec.syn.paid.fees')}</span>
              </dd>
              <dt>{say('bo.rec.pos.col.distributed')}</dt>
              <dd>
                {read.totals.distributed > 0
                  ? w.money(read.totals.distributed, read.totals.currency)
                  : say('bo.rec.dash')}
              </dd>
              {since && (
                <>
                  <dt>{say(she ? 'bo.rec.syn.since.f' : 'bo.rec.syn.since')}</dt>
                  <dd>
                    {w.date(since.on)}
                    <span className="bo-sub">
                      {say('bo.rec.syn.since.first', { fund: since.fund })}
                    </span>
                  </dd>
                </>
              )}
            </dl>
            <p className="iv-note" style={{ marginTop: 12 }}>
              <Icon name="info" />
              <span>{say('bo.rec.syn.example')}</span>
            </p>
          </>
        )}
      </div>
    </div>
  )
}

import {
  type FundRedemption,
  type FundRedemptions,
  type FundRequest,
  redemptionCalls,
} from '@1vest/portal/redemptions/server'
import { Badge, type BadgeTone, DemoTag, EmptyState, Icon, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { funds as allFunds, allSubscriptions, type Fund, holderOf } from '../../../../lib/core'
import {
  amountCell,
  bpText,
  dayMonth,
  daysSince,
  evergreen,
  exampleNavs,
  FILTERS,
  type FilterWord,
  holderGender,
  lockedUntil,
  monthOf,
  navText,
  runHref,
  unitsAskedText,
  unitsWords,
} from '../../../../lib/redemptions'
import { short, type Words, words } from '../../../../lib/say'
import { Pager, ViewSwitch } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { OpsTabs } from '../tabs'
import './rachats.css'

export const dynamic = 'force-dynamic'

const TONES: Record<FundRedemption['status'], BadgeTone> = {
  draft: 'neutral',
  awaiting_confirmation: 'neutral',
  requested: 'info',
  centralised: 'info',
  executed: 'success',
  partly_executed: 'warning',
  not_executed: 'plain',
  cancelled: 'plain',
}

/**
 * BO-83 « Rachats », the requests received (D3 v153 `BO-83-demandes`): the evergreen fund and
 * its next centralisation (« Centraliser », open from 5 pm on its day), the requests by filter,
 * the fund's centralisations, and how a request comes. The middle office's (#560): `core`
 * answers no one else.
 */
export default async function Redemptions({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const [subs, fundsById] = await Promise.all([allSubscriptions(), allFunds()])
  const toCheck = (subs ?? []).filter(
    (s) => (s.funds?.toCheck ?? 0) > 0 || s.payment?.status === 'mismatch',
  ).length
  const open = evergreen(fundsById.values())
  const fund = open.find((f) => f.id === one(query.fonds)) ?? open[0]
  const word = (one(query.filtre) ?? 'toutes') as FilterWord
  const filter = Object.hasOwn(FILTERS, word) ? FILTERS[word] : null
  const asked = Number(one(query.page) ?? 1)
  const read = fund
    ? await redemptionCalls('backoffice').fundRequests(fund.id, {
        ...(filter ? { filter } : {}),
        ...(Number.isInteger(asked) && asked > 1 ? { page: asked } : {}),
      })
    : null

  return (
    <Page>
      <Outcome query={query} w={w} />
      <OpsTabs current="rach" toCheck={toCheck} w={w} />
      {!fund ? (
        <div className="iv-box">
          <EmptyState title={say('bo.rach.none.title')}>{say('bo.rach.none.text')}</EmptyState>
        </div>
      ) : !read ? (
        <StatusBanner tone="warning" wide locale={w.locale}>
          {say('bo.unavailable')}
        </StatusBanner>
      ) : (
        <>
          {read.journeys.map((j) => (
            <JourneyBox key={j.centralisationDate} fund={fund} journey={j} w={w} />
          ))}
          <FundBox fund={fund} read={read} only={open.length === 1} w={w} />
          <div className="bo-head">
            <ViewSwitch
              label={say('bo.rach.filter')}
              name="filtre"
              value={Object.hasOwn(FILTERS, word) ? word : 'toutes'}
              options={[
                { value: 'toutes', label: say('bo.rach.filter.all', { n: read.counts.all }) },
                {
                  value: 'attente',
                  label: say('bo.rach.filter.awaiting', { n: read.counts.awaiting }),
                },
                {
                  value: 'a-centraliser',
                  label: say('bo.rach.filter.to_centralise', { n: read.counts.to_centralise }),
                },
                {
                  value: 'centralisees',
                  label: say('bo.rach.filter.centralised', { n: read.counts.centralised }),
                },
                { value: 'terminees', label: say('bo.rach.filter.done', { n: read.counts.done }) },
              ]}
            />
          </div>
          <Requests fund={fund} read={read} w={w} />
          {read.page.pages > 1 && (
            <nav className="bo-pager" aria-label={say('bo.rach.pages')}>
              <span className="bo-sub">
                {say('bo.rach.range', {
                  from: (read.page.current - 1) * read.page.size + 1,
                  to: Math.min(read.page.current * read.page.size, read.page.total),
                  total: read.page.total,
                })}
              </span>
              <Pager
                label={say('bo.rach.pages')}
                current={read.page.current}
                total={read.page.pages}
                query={new URLSearchParams({
                  ...(open.length > 1 ? { fonds: fund.id } : {}),
                  ...(filter ? { filtre: word } : {}),
                }).toString()}
                locale={w.locale}
              />
            </nav>
          )}
          <Runs fund={fund} read={read} w={w} />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.rach.info')}</span>
          </p>
        </>
      )}
    </Page>
  )
}

/**
 * « Rachats de votre parcours guidé » (D3 v206 `BO-83-parcours-etats`, state 1): a day whose
 * waiting requests are all guided journeys' (those this visitor sees), centralised at once for
 * the demonstration. Above the fund's calendar box, which does not change.
 */
function JourneyBox({
  fund,
  journey,
  w,
}: {
  fund: Fund
  journey: FundRedemptions['journeys'][number]
  w: Words
}) {
  const { say } = w
  const received = journey.requests[0]?.confirmedAt ?? null
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rach.j.title')}</h2>
        <DemoTag locale={w.locale} />
        <span className="iv-muted">{say('bo.rach.j.journey')}</span>
      </div>
      <dl className="iv-facts" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
        <div>
          <dt>{say('bo.rach.j.fact.count')}</dt>
          <dd>
            {journey.requests.length}
            <small>
              {new Intl.ListFormat(w.locale, { type: 'conjunction' }).format(
                journey.requests.map((r) =>
                  say('bo.rach.j.holder', {
                    name: r.holderName,
                    units:
                      r.kind === 'amount'
                        ? w.money(r.amount)
                        : unitsWords(r.unitsScaled ?? 0, r.unitDecimals, w),
                  }),
                ),
              )}
            </small>
          </dd>
        </div>
        <div>
          <dt>{say('bo.rach.j.fact.calendar')}</dt>
          <dd>
            {w.date(journey.centralisationDate)}
            {received && (
              <small>
                {say('bo.rach.j.fact.calendar.sub', { month: monthOf(received.slice(0, 10), w) })}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>{say('bo.rach.j.fact.now')}</dt>
          <dd>
            {say('bo.rach.j.fact.now.value')}
            <small>{say('bo.rach.j.fact.now.sub')}</small>
          </dd>
        </div>
      </dl>
      <div className="iv-box__foot">
        <Link
          className="iv-button iv-button--primary"
          href={runHref(fund.id, journey.centralisationDate)}
        >
          {say('bo.rach.j.go')}
        </Link>
        <p className="iv-note bo83-foot-note">
          <Icon name="info" />
          <span>{say('bo.rach.j.note')}</span>
        </p>
      </div>
    </div>
  )
}

/** The fund and its next centralisation (`BO-83-demandes`, the first box). */
function FundBox({
  fund,
  read,
  only,
  w,
}: {
  fund: Fund
  read: FundRedemptions
  only: boolean
  w: Words
}) {
  const { say } = w
  const next = read.next
  const decimals = next.lines[0]?.unitDecimals ?? fund.shareClasses[0]?.unitDecimals ?? 0
  const opens = new Date(next.opensAt)
  const soon = Date.now() < opens.getTime()
  const capBp = next.capBp
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{fund.name}</h2>
        <span className="iv-muted">
          {say(only ? 'bo.rach.fund.evergreen' : 'bo.rach.fund.evergreen.many')}
        </span>
      </div>
      <dl className="iv-facts bo83-facts">
        <div>
          <dt>{say('bo.rach.fact.next')}</dt>
          <dd>
            {w.date(next.centralisationDate)}
            <small>{say('bo.rach.fact.next.sub', { month: monthOf(next.period.from, w) })}</small>
          </dd>
        </div>
        <div>
          <dt>{say('bo.rach.fact.count', { date: dayMonth(next.centralisationDate, w) })}</dt>
          <dd>
            {next.lines.length}
            {next.lines.length > 0 && (
              <small>{unitsAskedText(next.lines, decimals, w, true)}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>{say('bo.rach.fact.amount')}</dt>
          <dd>
            {w.money(next.estimated)}
            {next.nav && (
              <small>
                {say('bo.rach.fact.amount.sub', {
                  date: w.date(next.nav.date),
                  nav: navText(next.nav.value, w),
                })}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>{say('bo.rach.fact.quarter')}</dt>
          <dd>
            {w.money(next.executedThisQuarter)}
            {capBp != null && (
              <small>{say('bo.rach.fact.quarter.sub', { rate: bpText(capBp, w) })}</small>
            )}
          </dd>
        </div>
      </dl>
      <div className="iv-box__foot">
        {soon || next.lines.length === 0 ? (
          <button
            type="button"
            className="iv-button iv-button--primary is-locked"
            aria-disabled="true"
            aria-describedby="bo83-soon"
          >
            <Icon name="lock" size="sm" />
            {say('bo.rach.centralise')}
          </button>
        ) : (
          <Link
            className="iv-button iv-button--primary"
            href={runHref(fund.id, next.centralisationDate)}
          >
            {say('bo.rach.centralise')}
          </Link>
        )}
        <p className="iv-note bo83-foot-note" id="bo83-soon">
          <Icon name="clock" />
          <span>
            {soon ? lockedUntil(next.centralisationDate, w) : say('bo.rach.centralise.rule')}
          </span>
        </p>
      </div>
    </div>
  )
}

/** « Demandes de rachat »: one line per request, oldest first, 50 a page (D3 v161 17). */
async function Requests({ fund, read, w }: { fund: Fund; read: FundRedemptions; w: Words }) {
  const { say } = w
  // « part A »: the class of the requests listed and to centralise, when they are of one.
  const classIds = new Set([
    ...read.items.map((r) => r.shareClassId),
    ...read.next.lines.map((l) => l.request.shareClassId),
  ])
  const cls =
    classIds.size === 1
      ? fund.shareClasses.find((c) => classIds.has(c.id))
      : fund.shareClasses.length === 1
        ? fund.shareClasses[0]
        : undefined
  const decimals = read.items[0]?.unitDecimals ?? cls?.unitDecimals ?? 0
  const nav = read.next.nav
  const holders = new Map(
    await Promise.all(
      [...new Set(read.items.map((r) => r.holderId))].map(
        async (id) => [id, holderGender(await holderOf(id))] as const,
      ),
    ),
  )
  const what = cls ? say('bo.fund.class', { fund: fund.name, class: cls.code }) : fund.name
  const note = {
    what,
    today: w.date(new Date().toISOString()),
    fraction: say(`bo.rach.fraction.${Math.min(decimals, 4)}`),
    ...(nav ? { nav: navText(nav.value, w), date: w.date(nav.date) } : {}),
  }
  const examples = exampleNavs(read.items)
  return (
    <Region cls="iv-datatable-wrap" by="bo83-liste">
      <table className="iv-datatable iv-datatable--dense">
        <caption id="bo83-liste">
          {say('bo.rach.list')}
          <small>
            {say(nav ? 'bo.rach.list.note' : 'bo.rach.list.note.nonav', note)}
            {examples.length > 0 && (
              <>
                {' '}
                {say(examples.length === 1 ? 'bo.rach.list.example' : 'bo.rach.list.example.many', {
                  dates: examples.map((d) => w.date(d)).join(', '),
                })}
              </>
            )}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.rach.col.holder')}</th>
            <th scope="col" className="is-num" style={{ width: 124 }}>
              {say('bo.rach.col.ask')}
            </th>
            <th scope="col" className="is-num" style={{ width: 124 }}>
              {say('bo.rach.col.estimate')}
            </th>
            <th scope="col" style={{ width: 178 }}>
              {say('bo.rach.col.by')}
            </th>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.rach.col.confirmation')}
            </th>
            <th scope="col" style={{ width: 112 }}>
              {say('bo.rach.col.centralisation')}
            </th>
            <th scope="col" style={{ width: 204 }}>
              {say('bo.rach.col.state')}
            </th>
          </tr>
        </thead>
        <tbody>
          {read.items.length === 0 && (
            <tr>
              <td colSpan={7}>
                <span className="iv-muted">{say('bo.rach.empty')}</span>
              </td>
            </tr>
          )}
          {read.items.map((r) => (
            <RequestRow
              key={r.id}
              r={r}
              gender={holders.get(r.holderId) ?? 'm'}
              nav={nav?.value ?? null}
              now={read.journeys.some((j) => j.centralisationDate === r.cutOffDate)}
              w={w}
            />
          ))}
        </tbody>
      </table>
    </Region>
  )
}

function RequestRow({
  r,
  gender,
  nav,
  now,
  w,
}: {
  r: FundRequest
  gender: 'f' | 'm' | 'org'
  nav: string | null
  /** Its day holds a guided journey's requests only: « Maintenant » (D3 v206, state 1). */
  now: boolean
  w: Words
}) {
  const { say } = w
  const d = r.unitDecimals
  const awaiting = r.status === 'awaiting_confirmation'
  const units = (scaled: number) => unitsWords(scaled, d, w)
  const amount = amountCell(r, nav, w)
  return (
    <tr>
      <td>
        <Link className="iv-link" href={`/investisseurs/${encodeURIComponent(r.holderId)}`}>
          <b>{r.holderName}</b>
        </Link>
        <span className="bo-sub">
          {awaiting
            ? say('bo.rach.entered', { date: w.date(r.requestedAt) })
            : say('bo.rach.received', { date: w.date(r.confirmedAt ?? r.requestedAt) })}
        </span>
        {r.journey && (
          <span className="bo-sub">
            <Badge tone="neutral">{say('bo.rach.j.tag')}</Badge>
          </span>
        )}
      </td>
      <td className="is-num">
        {r.kind === 'amount' ? w.money(r.amount) : units(r.unitsScaled ?? 0)}
        {r.kind === 'amount' ? (
          <span className="bo-sub">{say('bo.rach.amount')}</span>
        ) : (
          r.allUnits && <span className="bo-sub">{say('bo.rach.all')}</span>
        )}
      </td>
      <td className="is-num">
        {amount ? (
          <>
            {amount.value}
            {amount.sub && <span className="bo-sub">{amount.sub}</span>}
          </>
        ) : (
          <span className="iv-muted">{say('bo.none.mark')}</span>
        )}
      </td>
      <td>
        {r.preparedBy ? (
          <>
            {r.preparedBy.name}
            <span className="bo-sub">{r.preparedBy.firmName}</span>
          </>
        ) : (
          <>
            {say(
              gender === 'f'
                ? 'bo.rach.self.f'
                : gender === 'org'
                  ? 'bo.rach.self.org'
                  : 'bo.rach.self',
            )}
            <span className="bo-sub">{say('bo.rach.no.adviser')}</span>
          </>
        )}
      </td>
      <td>
        {r.preparedBy && r.confirmedAt ? (
          <>
            {say('bo.rach.confirmed')}
            <span className="bo-sub">
              {say('bo.rach.confirmed.on', { date: w.date(r.confirmedAt) })}
            </span>
          </>
        ) : awaiting ? (
          <>
            {say('bo.rach.waiting')}
            <span className="bo-sub">{waitedFor(r.requestedAt, w)}</span>
          </>
        ) : (
          <span className="iv-muted">{say('bo.rach.not.applicable')}</span>
        )}
      </td>
      <td>
        {r.status === 'cancelled' ? (
          <span className="iv-muted">{say('bo.rach.no.centralisation')}</span>
        ) : now && r.journey && r.status === 'requested' && r.cutOffDate ? (
          // D3 v206: centralised at once for the demonstration, not on the fund's day.
          <>
            {say('bo.rach.j.now')}
            <span className="bo-sub">
              {say('bo.rach.j.instead', { date: w.date(r.cutOffDate) })}
            </span>
          </>
        ) : r.cutOffDate ? (
          <span className="iv-nowrap">{w.date(r.cutOffDate)}</span>
        ) : (
          <span className="iv-muted">{say('bo.rach.not.set')}</span>
        )}
      </td>
      <td>
        <Badge tone={TONES[r.status]}>{say(`bo.rach.state.${r.status}`)}</Badge>
        {r.status === 'centralised' && r.centralisedAt && (
          <span className="bo-sub">
            {say('bo.rach.state.at', {
              date: w.date(r.centralisedAt),
              time: w.time(r.centralisedAt),
            })}
          </span>
        )}
        {r.executedAt && (
          <span className="bo-sub">{say('bo.rach.state.on', { date: w.date(r.executedAt) })}</span>
        )}
        {r.status === 'cancelled' && r.cancelledAt && (
          <span className="bo-sub">
            {say(gender === 'f' ? 'bo.rach.cancelled.by.f' : 'bo.rach.cancelled.by', {
              date: w.date(r.cancelledAt),
            })}
          </span>
        )}
      </td>
    </tr>
  )
}

/** « Depuis 2 jours », « Depuis aujourd'hui ». */
function waitedFor(at: string, w: Words) {
  const n = daysSince(at)
  return n === 0
    ? w.say('bo.rach.waiting.today')
    : w.say(n === 1 ? 'bo.rach.waiting.one' : 'bo.rach.waiting.many', { n })
}

/** « Centralisations des rachats »: each centralised run, its execution and what it paid. */
function Runs({ fund, read, w }: { fund: Fund; read: FundRedemptions; w: Words }) {
  const { say } = w
  return (
    <Region cls="iv-datatable-wrap" by="bo83-passees">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo83-passees">
          {say('bo.rach.runs')}
          <small>{say('bo.rach.runs.note')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.rach.runs.date')}</th>
            <th scope="col">{say('bo.rach.runs.by')}</th>
            <th scope="col">{say('bo.rach.runs.executed')}</th>
            <th scope="col" className="is-num">
              {say('bo.rach.runs.requests')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.rach.runs.paid')}
            </th>
          </tr>
        </thead>
        <tbody>
          {read.runs.length === 0 && (
            <tr>
              <td colSpan={5}>
                <span className="iv-muted">
                  {say('bo.rach.runs.none', { date: w.date(read.next.centralisationDate) })}
                </span>
              </td>
            </tr>
          )}
          {read.runs.map((run) => (
            <tr key={run.id}>
              <td>
                <Link className="iv-link" href={runHref(fund.id, run.centralisationDate)}>
                  {w.date(
                    run.early && run.centralisedAt ? run.centralisedAt : run.centralisationDate,
                  )}
                </Link>
                {run.early && (
                  <span className="bo-sub">
                    {say('bo.rach.j.run', { date: w.date(run.centralisationDate) })}{' '}
                    <DemoTag locale={w.locale} />
                  </span>
                )}
              </td>
              <td>
                {short(run.centralisedBy)}
                {run.centralisedAt && (
                  <span className="bo-sub">{w.dateTime(run.centralisedAt)}</span>
                )}
              </td>
              <td>
                {run.executedAt ? (
                  <>
                    {w.date(run.executedAt)}
                    {run.demoNav && (
                      <span className="bo-sub">
                        {say('bo.rach.j.run.nav', { nav: navText(run.demoNav, w) })}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="iv-muted">{say('bo.rach.runs.not.yet')}</span>
                )}
              </td>
              <td className="is-num">{run.requests}</td>
              <td className="is-num">
                {run.status === 'executed' ? (
                  w.money(run.paid)
                ) : (
                  <span className="iv-muted">{say('bo.none.mark')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  )
}

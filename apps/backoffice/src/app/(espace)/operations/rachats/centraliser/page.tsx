import {
  type FundRedemptions,
  type RunLine,
  type RunPreview,
  redemptionCalls,
} from '@1vest/portal/redemptions/server'
import {
  Badge,
  type BadgeTone,
  DemoTag,
  EmptyState,
  Icon,
  RunAnomalies,
  RunFacts,
  Select,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { funds as allFunds, type Fund } from '../../../../../lib/core'
import {
  appliedRatio,
  bpText,
  evergreen,
  lockedUntil,
  monthOf,
  navText,
  roundedText,
  runHref,
  servedLine,
  unitsAskedText,
  unitsText,
  unitsWords,
} from '../../../../../lib/redemptions'
import { short, type Words, words } from '../../../../../lib/say'
import { FilterForm, SubmitOnce } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlDialog } from '../../../_parts/overlay'
import { Region } from '../../../_parts/region'
import {
  centraliseRedemptions,
  executeRedemptions,
  removeRedemptionCap,
  setRedemptionCap,
} from '../actions'
import { DemoNavExecute } from './demo-nav'
import '../rachats.css'

export const dynamic = 'force-dynamic'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const FULL = 10_000

const OUTCOME_TONES: Record<RunLine['outcome'], BadgeTone> = {
  executed: 'success',
  partly_executed: 'warning',
  not_executed: 'plain',
}

/**
 * BO-83, the run of a fund's redemptions on a centralisation day (D3 v153 `BO-83-centralisation`,
 * `-plafond-motif`, `-plafond`, `-execution`): the requests received in the period (step 1); the
 * preview, the cap with its « Motif » and « Centraliser les demandes », open from 5 pm on the
 * day (step 2); once centralised, the execution at the NAV that follows (step 3). Nothing of a
 * run is undone in the application; `core` decides every rule.
 */
export default async function RedemptionRun({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say } = w
  const open = evergreen((await allFunds()).values())
  const fund = open.find((f) => f.id === one(query.fonds)) ?? open[0]
  const calls = redemptionCalls('backoffice')
  // Its lines are the requests still waiting, the oldest first: the days they name are choices.
  const read = fund ? await calls.fundRequests(fund.id, { filter: 'to_centralise' }) : null
  const asked = one(query.date)
  const date = asked && DAY.test(asked) ? asked : read?.next.centralisationDate
  const preview = fund && date ? await calls.preview(fund.id, date) : null
  const here = fund && date ? runHref(fund.id, date) : '/operations/rachats'
  const back = (
    <div className="bo-head">
      <Link className="iv-link iv-link--back" href="/operations/rachats">
        <Icon name="chevron-left" />
        {say('bo.rach.back')}
      </Link>
    </div>
  )
  if (!fund || !read || !preview)
    return (
      <Page>
        <Outcome query={query} w={w} />
        {back}
        <StatusBanner tone="warning" wide locale={w.locale}>
          {say('bo.unavailable')}
        </StatusBanner>
      </Page>
    )

  const status = preview.run?.status ?? 'preparing'
  const centralised = status !== 'preparing'
  const capped = preview.run?.capRatioBp != null
  const period = { from: w.date(preview.period.from), to: w.date(preview.period.to) }
  const n = preview.lines.length
  const phase = phaseOf(preview.period)
  // A J5 run (D3 v206, states 2 to 5): step 1 done, the requests that came from the journey.
  const journey = preview.early || (preview.journeysOnly && !centralised)
  const s1Done = phase === 'closed' || journey
  // « part A »: the class of the run's requests, when they are of one.
  return (
    <Page>
      {one(query.fait) === 'rach.executed' && !one(query.erreur) ? (
        // D3 v161 14: what the execution changed, after « Rachats exécutés. ».
        <StatusBanner tone="success" wide title={say('bo.done.rach.executed')} locale={w.locale}>
          {n === 1 && preview.lines[0]
            ? // Asked by her alone, no adviser is told (N19 goes to the firm that prepared it).
              `${say(
                preview.lines[0].request.adviserFirmId
                  ? 'bo.done.rach.executed.one'
                  : 'bo.done.rach.executed.one.direct',
                {
                  status: say(`bo.rach.state.${preview.lines[0].outcome}`),
                },
              )}${preview.lines[0].outcome === 'not_executed' ? '' : ` ${say('bo.done.rach.payment')}`}`
            : say(
                preview.lines.every((l) => l.outcome === 'executed')
                  ? 'bo.done.rach.executed.all'
                  : 'bo.done.rach.executed.mixed',
                { n },
              )}
        </StatusBanner>
      ) : (
        <Outcome query={query} w={w} />
      )}
      {back}
      <ol className="iv-run" aria-label={say('bo.rach.run')}>
        {/* D3 v164 19 and v166 21: step 1 keeps its number while its period is open or to come,
            whatever the count; done, with its check, once closed, the day after its last day.
            « Voir » only with a request. */}
        <li className={`iv-run__step ${s1Done ? 'is-done' : 'is-todo'}`}>
          <div className="iv-run__head">
            <span className="iv-run__num" aria-hidden="true">
              {s1Done ? <Icon name="check" /> : 1}
            </span>
            <h2>
              <span className="iv-sr">{say('bo.cen.step', { n: 1 })}</span>
              {say('bo.rach.s1')}
              <span className="iv-sr">
                {say(s1Done ? 'bo.cen.state.done' : `bo.rach.s1.state.${phase}`)}
              </span>
            </h2>
            {n > 0 && (
              <Link
                className="iv-button iv-button--tertiary iv-button--sm"
                href={`/operations/rachats${open.length > 1 ? `?fonds=${encodeURIComponent(fund.id)}` : ''}`}
              >
                {say('bo.rach.s1.see')}
                <span className="iv-sr">{say('bo.rach.s1.see.what')}</span>
              </Link>
            )}
            <p className="iv-run__summary">
              {journey ? (
                <>
                  {say(n === 1 ? 'bo.rach.j.s1.one' : 'bo.rach.j.s1.many', {
                    n,
                    holders: new Intl.ListFormat(w.locale, { type: 'conjunction' }).format(
                      preview.lines.map((l) =>
                        say('bo.rach.j.holder', {
                          name: l.holderName,
                          units: unitsWords(
                            l.request.unitsScaled ?? l.servedScaled,
                            l.unitDecimals,
                            w,
                          ),
                        }),
                      ),
                    ),
                  })}{' '}
                  <Badge tone="neutral">{say('bo.rach.j.tag')}</Badge>
                </>
              ) : phase === 'closed' ? (
                say(n === 0 ? 'bo.rach.s1.none' : n === 1 ? 'bo.rach.s1.one' : 'bo.rach.s1.many', {
                  n,
                  ...period,
                })
              ) : n === 0 ? (
                say(`bo.rach.s1.${phase}`, period)
              ) : (
                // D3 v166 21: requests already in, more may come until the last day.
                say(n === 1 ? 'bo.rach.s1.open.one' : 'bo.rach.s1.open.many', { n, ...period })
              )}
            </p>
          </div>
        </li>
        {centralised ? (
          <li className="iv-run__step is-done">
            <div className="iv-run__head">
              <span className="iv-run__num" aria-hidden="true">
                <Icon name="check" />
              </span>
              <h2>
                <span className="iv-sr">{say('bo.cen.step', { n: 2 })}</span>
                {say('bo.rach.s2')}
                <span className="iv-sr">{say('bo.cen.state.done')}</span>
              </h2>
              <p className="iv-run__summary">
                {centralisedSummary(preview, read, w)}
                {preview.early && (
                  <>
                    {' '}
                    <DemoTag locale={w.locale} />
                  </>
                )}
              </p>
            </div>
          </li>
        ) : preview.journeysOnly ? (
          <JourneyCentraliseStep fund={fund} preview={preview} here={here} w={w} />
        ) : (
          <CentraliseStep
            fund={fund}
            funds={open}
            read={read}
            preview={preview}
            here={here}
            w={w}
          />
        )}
        <ExecuteStep preview={preview} here={here} w={w} />
      </ol>
      {!centralised && !capped && preview.capAmount !== null && one(query.plafond) === '1' && (
        <CapDialog fund={fund} preview={preview} here={here} w={w} />
      )}
    </Page>
  )
}

/**
 * Where the run's period of requests stands today, Paris time (D3 v164 19 and 20): still
 * receiving them, not begun yet, or closed the day after its last day.
 */
function phaseOf(period: { from: string; to: string }): 'coming' | 'open' | 'closed' {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  return today < period.from ? 'coming' : today <= period.to ? 'open' : 'closed'
}

/** « Centralisée le 30/11/2026 à 17:12, par vous, … ». */
function centralisedSummary(preview: RunPreview, read: FundRedemptions, w: Words) {
  const { say } = w
  const run = preview.run
  const by = read.runs.find((r) => r.id === run?.id)?.centralisedBy ?? null
  const mine = !!run?.centralisedBy && w.me?.user.id === run.centralisedBy
  const decimals = preview.lines[0]?.unitDecimals ?? 0
  const n = preview.lines.length
  if (preview.early)
    return say('bo.rach.j.s2.done', {
      date: w.date(run?.centralisedAt),
      time: w.time(run?.centralisedAt),
      by: mine || !by ? say('bo.rach.s2.by.me') : say('bo.rach.s2.by', { name: short(by) }),
      count: say(n === 1 ? 'bo.rach.count.one' : 'bo.rach.count.many', { n }),
      units: unitsAskedText(preview.lines, decimals, w),
      calendar: w.date(preview.centralisationDate),
    })
  return say('bo.rach.s2.done', {
    date: w.date(run?.centralisedAt),
    time: w.time(run?.centralisedAt),
    by: mine
      ? say('bo.rach.s2.by.me')
      : by
        ? say('bo.rach.s2.by', { name: short(by) })
        : say('bo.rach.s2.by.me'),
    cap:
      run?.capRatioBp != null
        ? say('bo.rach.s2.cap', { ratio: bpText(run.capRatioBp, w) })
        : say('bo.rach.s2.no.cap'),
    count: say(n === 1 ? 'bo.rach.count.one' : 'bo.rach.count.many', { n }),
    units: unitsAskedText(preview.lines, decimals, w),
  })
}

/** The holder, and who entered the request: « Julien Abadie, Hélianthe Patrimoine ». */
function Holder({ line, w, journey }: { line: RunLine; w: Words; journey?: boolean }) {
  return (
    <th scope="row" className="iv-datatable__rowhead">
      <Link
        className="iv-link"
        href={`/investisseurs/${encodeURIComponent(line.request.holderId)}`}
      >
        {line.holderName}
      </Link>
      <small>
        {line.preparedBy
          ? w.say('bo.rach.p.prepared', {
              name: line.preparedBy.name,
              firm: line.preparedBy.firmName,
            })
          : w.say('bo.rach.no.adviser')}
      </small>
      {journey && (
        <span className="bo-sub">
          <Badge tone="neutral">{w.say('bo.rach.j.tag')}</Badge>
        </span>
      )}
    </th>
  )
}

/** Step 2, « Centraliser » (`BO-83-centralisation`, `-plafond`). */
function CentraliseStep({
  fund,
  funds,
  read,
  preview,
  here,
  w,
}: {
  fund: Fund
  funds: Fund[]
  read: FundRedemptions
  preview: RunPreview
  here: string
  w: Words
}) {
  const { say, locale } = w
  const lines = preview.lines
  const decimals = lines[0]?.unitDecimals ?? fund.shareClasses[0]?.unitDecimals ?? 0
  const units = (scaled: number) => unitsText(scaled, decimals, w)
  const ratio = appliedRatio(preview)
  const capped = ratio !== null
  const rows = lines.map((l) => ({ line: l, ...servedLine(l, ratio) }))
  const total = {
    served: rows.reduce((s, r) => s + (r.units ?? 0), 0),
    unserved: rows.reduce((s, r) => s + (r.unserved ?? 0), 0),
    amount: rows.reduce((s, r) => s + r.amount, 0),
  }
  const net = preview.netAssets
  const shareBp = net && net.amount > 0 ? (preview.estimated * FULL) / net.amount : null
  const shareText =
    shareBp === null
      ? say('bo.rach.p.share.none')
      : shareBp < 1
        ? say('bo.rach.p.share.small')
        : bpText(Math.round(shareBp), w)
  const capRoom =
    preview.capAmount === null ? null : Math.max(preview.capAmount - preview.executedThisQuarter, 0)
  const soon = Date.now() < new Date(preview.opensAt).getTime()
  const locked = soon || lines.length === 0
  // The period still receives requests until its last day, Paris time (or has not begun).
  const phase = phaseOf(preview.period)
  const open = phase !== 'closed'
  // The days the fund can be centralised on: the next, those whose requests wait, those to execute.
  const days = [
    ...new Set([
      preview.centralisationDate,
      read.next.centralisationDate,
      ...read.items
        .filter((i) => i.status === 'requested' && i.cutOffDate)
        .map((i) => i.cutOffDate as string),
      ...read.runs.filter((r) => r.status === 'centralised').map((r) => r.centralisationDate),
    ]),
  ].sort()
  return (
    <li className="iv-run__step is-current" aria-current="step">
      <div className="iv-run__head">
        <span className="iv-run__num" aria-hidden="true">
          {2}
        </span>
        <h2>
          <span className="iv-sr">{say('bo.cen.step', { n: 2 })}</span>
          {say('bo.rach.s2')}
          <span className="iv-sr">{say('bo.cen.state.current')}</span>
        </h2>
      </div>
      <div className="iv-run__body">
        <FilterForm>
          <div className="iv-run__fields">
            <Select
              name="fonds"
              label={say('bo.rach.fund')}
              defaultValue={fund.id}
              options={funds.map((f) => ({ value: f.id, label: f.name }))}
              locale={locale}
            />
            <Select
              name="date"
              label={say('bo.rach.date')}
              help={say('bo.rach.date.help', {
                from: w.date(preview.period.from),
                to: w.date(preview.period.to),
              })}
              defaultValue={preview.centralisationDate}
              options={days.map((d) => ({ value: d, label: w.date(d) }))}
              locale={locale}
            />
            <div />
          </div>
        </FilterForm>
        <RunFacts
          facts={[
            { label: say('bo.rach.p.count'), value: String(lines.length) },
            {
              label: say('bo.rach.p.units'),
              // D3 v161 11: « Aucune » on a date with no request, and nothing else.
              value:
                lines.length === 0 ? (
                  <span className="iv-muted">{say('bo.rach.p.units.none')}</span>
                ) : (
                  unitsAskedText(lines, decimals, w)
                ),
            },
            ...(lines.length === 0
              ? []
              : [
                  {
                    label: say('bo.rach.p.amount'),
                    value: w.money(preview.estimated),
                    detail: preview.nav
                      ? say('bo.rach.p.amount.sub', {
                          nav: navText(preview.nav.value, w),
                          date: w.date(preview.nav.date),
                        })
                      : undefined,
                  },
                  {
                    label: say('bo.rach.p.share'),
                    value: net ? shareText : <span className="iv-muted">{shareText}</span>,
                    detail: net
                      ? say('bo.rach.p.share.sub', {
                          amount: w.money(net.amount, 'EUR', 0),
                          date: w.date(net.asOf),
                        })
                      : say('bo.rach.p.share.none.sub'),
                  },
                ]),
          ]}
        />
        {capped && preview.capBp != null && (
          <>
            <StatusBanner
              // D3 v161 13: a cap the period fits under reduces nothing, an information.
              tone={ratio < FULL ? 'warning' : 'info'}
              wide
              title={
                ratio < FULL
                  ? say('bo.rach.cap.on', { ratio: bpText(ratio, w) })
                  : say('bo.rach.cap.on.whole')
              }
              actions={
                <form action={removeRedemptionCap}>
                  <input type="hidden" name="fund" value={fund.id} />
                  <input type="hidden" name="date" value={preview.centralisationDate} />
                  <input type="hidden" name="back" value={here} />
                  <SubmitOnce
                    className="iv-button iv-button--secondary iv-button--sm"
                    label={say('bo.rach.cap.remove')}
                  />
                </form>
              }
              locale={locale}
            >
              {say(ratio < FULL ? 'bo.rach.cap.on.over' : 'bo.rach.cap.on.fits', {
                rate: bpText(preview.capBp, w),
                cap: w.money(preview.capAmount),
                amount: w.money(preview.estimated),
                share:
                  shareBp !== null && shareBp < 1 ? say('bo.rach.p.share.small.inline') : shareText,
              })}
            </StatusBanner>
            <dl className="iv-kv">
              <dt>{say('bo.rach.cap.reason')}</dt>
              <dd>{preview.run?.capReason}</dd>
              <dt>{say('bo.rach.cap.by')}</dt>
              <dd>
                {say('bo.rach.cap.by.value', {
                  name: short(preview.capSetByName),
                  date: w.date(preview.run?.capSetAt),
                  time: w.time(preview.run?.capSetAt),
                })}
              </dd>
            </dl>
          </>
        )}
        {lines.length === 0 ? (
          <div className="iv-box">
            <EmptyState icon="document" headingLevel="h3" title={say('bo.rach.p.empty')}>
              {/* While its month runs, a request received still joins this date. */}
              {open &&
                say('bo.rach.p.empty.open', {
                  month: monthOf(preview.period.from, w),
                  to: w.date(preview.period.to),
                })}
            </EmptyState>
          </div>
        ) : (
          <Region cls="iv-run__table" by="bo83c-apercu">
            <table className="iv-datatable">
              <caption id="bo83c-apercu" className="iv-sr">
                {say('bo.rach.p.table')}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('bo.rach.col.holder')}</th>
                  <th scope="col" style={{ width: 130 }}>
                    {say('bo.rach.p.received')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 170 }}>
                    {say('bo.rach.p.asked')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 150 }}>
                    {say('bo.rach.p.served')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 170 }}>
                    {say('bo.rach.p.unserved')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 180 }}>
                    {say('bo.rach.p.estimate')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ line, units: s, unserved, amount }) => {
                  const r = line.request
                  const d = line.unitDecimals
                  return (
                    <tr key={r.id}>
                      <Holder line={line} w={w} />
                      <td>
                        <span className="iv-nowrap">{w.date(r.confirmedAt ?? r.requestedAt)}</span>
                      </td>
                      <td className="is-num">
                        {r.kind === 'amount' ? (
                          <AtExecution amount={r.amount} w={w} />
                        ) : (
                          <>
                            {unitsText(r.unitsScaled ?? 0, d, w)}
                            {r.allUnits && <span className="bo-sub">{say('bo.rach.all')}</span>}
                          </>
                        )}
                      </td>
                      <td className="is-num">
                        {s === null ? (
                          <span className="iv-muted">{say('bo.rach.p.at.execution')}</span>
                        ) : (
                          unitsText(s, d, w)
                        )}
                      </td>
                      <td className="is-num">
                        {unserved ? (
                          unitsText(unserved, d, w)
                        ) : (
                          <span className="iv-muted">{say('bo.rach.p.none')}</span>
                        )}
                      </td>
                      <td className="is-num">{w.money(amount)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    {say(lines.length === 1 ? 'bo.rach.p.total.one' : 'bo.rach.p.total.many', {
                      n: lines.length,
                    })}
                  </th>
                  <td />
                  <td className="is-num">{unitsAskedText(lines, decimals, w)}</td>
                  <td className="is-num">{units(total.served)}</td>
                  <td className="is-num">
                    {total.unserved ? (
                      units(total.unserved)
                    ) : (
                      <span className="iv-muted">{say('bo.rach.p.none')}</span>
                    )}
                  </td>
                  <td className="is-num">{w.money(total.amount)}</td>
                </tr>
              </tfoot>
            </table>
          </Region>
        )}
        <AmountNote lines={lines} w={w} />
        {/* D3 v161 11: a date with no request says nothing of how one is served. */}
        {lines.length > 0 && (
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {capped
                ? say('bo.rach.p.note.cap', {
                    ratio: bpText(ratio, w),
                    fraction: roundedText('down', decimals, w),
                  })
                : say('bo.rach.p.note')}
            </span>
          </p>
        )}
        {lines.length > 0 && !capped && preview.capBp != null && !net && (
          <p className="iv-note bo83-cap-note">
            <Icon name="info" />
            <span>{say('bo.rach.cap.note.none')}</span>
          </p>
        )}
        {lines.length > 0 && !capped && preview.capBp != null && preview.capAmount != null && (
          <div className="bo-head">
            <p className="iv-note bo83-cap-note">
              <Icon name="info" />
              <span>
                {say('bo.rach.cap.note', {
                  rate: bpText(preview.capBp, w),
                  cap: w.money(preview.capAmount),
                  done: w.money(preview.executedThisQuarter),
                })}
              </span>
            </p>
            {lines.length > 0 && capRoom !== null && (
              <Link
                className="iv-button iv-button--secondary"
                href={`${here}&plafond=1`}
                scroll={false}
              >
                {say('bo.rach.cap.set')}
              </Link>
            )}
          </div>
        )}
        {lines.length === 0 && !open ? (
          // D3 v164 20: closed with no request, nothing can join it: no button, no « Disponible… ».
          <div className="iv-run__go">
            <p>
              <Icon name="info" />
              <span>{say('bo.rach.go.empty.closed')}</span>
            </p>
          </div>
        ) : (
          <form action={centraliseRedemptions} className="iv-run__go">
            <input type="hidden" name="fund" value={fund.id} />
            <input type="hidden" name="date" value={preview.centralisationDate} />
            <input type="hidden" name="back" value={here} />
            {lines.length === 0 && (
              <p>
                <Icon name="info" />
                <span>{say('bo.rach.go.empty.open', { to: w.date(preview.period.to) })}</span>
              </p>
            )}
            <p id="bo83-go" className={lines.length === 0 ? 'bo-sub' : undefined}>
              {lines.length > 0 && <Icon name="info" />}
              <span>
                {lines.length === 0
                  ? say('bo.rach.go.empty.when.open', {
                      date: w.date(preview.centralisationDate),
                      to: w.date(preview.period.to),
                    })
                  : soon
                    ? lockedUntil(preview.centralisationDate, w)
                    : [
                        say('ui.run.warning'),
                        say(lines.length === 1 ? 'bo.rach.go.note.one' : 'bo.rach.go.note.many', {
                          n: lines.length,
                        }),
                        capped ? say('bo.rach.go.note.cap') : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
              </span>
            </p>
            {locked ? (
              <button
                type="button"
                className="iv-button iv-button--primary is-locked"
                aria-disabled="true"
                aria-describedby="bo83-go"
              >
                <Icon name="lock" size="sm" />
                {say('bo.rach.go')}
              </button>
            ) : (
              <SubmitOnce className="iv-button iv-button--primary" label={say('bo.rach.go')} />
            )}
          </form>
        )}
      </div>
    </li>
  )
}

/** Step 3, « Exécuter » (`BO-83-execution`): to come, under way, or done. */
function ExecuteStep({ preview, here, w }: { preview: RunPreview; here: string; w: Words }) {
  const { say, locale } = w
  const status = preview.run?.status ?? 'preparing'
  const head = (state: 'todo' | 'current' | 'done') => (
    <div className="iv-run__head">
      <span className="iv-run__num" aria-hidden="true">
        {state === 'done' ? <Icon name="check" /> : 3}
      </span>
      <h2>
        <span className="iv-sr">{say('bo.cen.step', { n: 3 })}</span>
        {say('bo.rach.s3')}
        <span className="iv-sr">{say(`bo.cen.state.${state}`)}</span>
      </h2>
      {state !== 'current' && <p className="iv-run__summary">{summary(state)}</p>}
    </div>
  )
  const lines = preview.lines
  const decimals = lines[0]?.unitDecimals ?? 0
  const units = (scaled: number) => unitsText(scaled, decimals, w)
  const e = preview.execution
  const navDate = e?.navDate ?? preview.executesAt
  const amounts = lines.map((l) => l.amount)
  const priced = amounts.every((a) => a !== null)
  const total = priced ? amounts.reduce((s: number, a) => s + (a ?? 0), 0) : null
  // A request by amount before its NAV: its units come at the execution (D3 v161 15).
  const pending = (l: RunLine) => l.request.kind === 'amount' && l.amount === null
  const runRatio = preview.run?.capRatioBp ?? FULL
  function summary(state: 'todo' | 'done') {
    if (state === 'todo' && preview.journeysOnly) return say('bo.rach.j.s3.todo')
    if (state === 'done' && e?.demo) {
      const me = !!preview.run?.executedBy && w.me?.user.id === preview.run.executedBy
      return (
        <>
          {say('bo.rach.j.s3.done', {
            date: w.date(preview.run?.executedAt),
            time: w.time(preview.run?.executedAt),
            who:
              me || !preview.executedByName
                ? say('bo.rach.s2.by.me')
                : say('bo.rach.s2.by', { name: short(preview.executedByName) }),
            nav: e.navValue ? navText(e.navValue, w) : '',
            count: say(lines.length === 1 ? 'bo.rach.executed.one' : 'bo.rach.executed.many', {
              n: lines.length,
            }),
            amount: w.money(total ?? 0),
          })}{' '}
          <DemoTag locale={locale} />
        </>
      )
    }
    if (state === 'todo')
      return navDate
        ? say('bo.rach.s3.todo', { date: w.date(navDate) })
        : say('bo.rach.s3.todo.nodate')
    const mine = !!preview.run?.executedBy && w.me?.user.id === preview.run.executedBy
    return (
      <>
        {say('bo.rach.s3.done', {
          date: w.date(preview.run?.executedAt),
          time: w.time(preview.run?.executedAt),
          who:
            mine || !preview.executedByName
              ? say('bo.rach.s2.by.me')
              : say('bo.rach.s2.by', { name: short(preview.executedByName) }),
          nav: w.date(navDate),
          count: say(lines.length === 1 ? 'bo.rach.executed.one' : 'bo.rach.executed.many', {
            n: lines.length,
          }),
          amount: w.money(total ?? 0),
          by: w.date(e?.paymentBy),
        })}
        {e?.entered && (
          <>
            {' '}
            <DemoTag locale={locale} />
          </>
        )}
      </>
    )
  }
  // D3 v164 20: a period closed with no request has nothing to execute.
  if (status === 'preparing' && lines.length === 0 && phaseOf(preview.period) === 'closed')
    return (
      <li className="iv-run__step is-todo">
        <div className="iv-run__head">
          <span className="iv-run__num" aria-hidden="true">
            {3}
          </span>
          <h2>
            <span className="iv-sr">{say('bo.cen.step', { n: 3 })}</span>
            {say('bo.rach.s3')}
            <span className="iv-sr">{say('bo.rach.s3.state.none')}</span>
          </h2>
          <p className="iv-run__summary">{say('bo.rach.s3.none')}</p>
        </div>
      </li>
    )
  // D3 v164 19: no request yet, its period still open or to come.
  if (status === 'preparing' && lines.length === 0)
    return (
      <li className="iv-run__step is-todo">
        <div className="iv-run__head">
          <span className="iv-run__num" aria-hidden="true">
            {3}
          </span>
          <h2>
            <span className="iv-sr">{say('bo.cen.step', { n: 3 })}</span>
            {say('bo.rach.s3')}
            <span className="iv-sr">{say('bo.cen.state.todo')}</span>
          </h2>
          <p className="iv-run__summary">{say('bo.rach.s3.open')}</p>
        </div>
      </li>
    )
  if (status === 'preparing') return <li className="iv-run__step is-todo">{head('todo')}</li>
  if (status === 'executed') return <li className="iv-run__step is-done">{head('done')}</li>
  if (e?.demo) return <DemoExecuteStep preview={preview} here={here} head={head('current')} w={w} />
  const missing = e?.navMissing ?? true
  const day = navDate ? w.date(navDate) : ''
  return (
    <li className="iv-run__step is-current" aria-current="step">
      {head('current')}
      <div className="iv-run__body">
        <RunFacts
          facts={[
            {
              label: navDate ? say('bo.rach.e.nav', { date: day }) : say('bo.rach.e.nav.nodate'),
              value:
                missing || !e?.navValue ? (
                  say('bo.rach.e.nav.missing')
                ) : (
                  <>
                    {navText(e.navValue, w)}
                    {e.entered && (
                      <>
                        {' '}
                        <DemoTag locale={locale} />
                      </>
                    )}
                  </>
                ),
              detail:
                !missing && e?.entered
                  ? e.entered.by === w.me?.user.id || !e.entered.byName
                    ? say('bo.rach.e.nav.entered.me', { date: w.date(e.entered.at) })
                    : say('bo.rach.e.nav.entered', {
                        name: short(e.entered.byName),
                        date: w.date(e.entered.at),
                      })
                  : undefined,
            },
            { label: say('bo.rach.e.count'), value: String(lines.length) },
            {
              label: say('bo.rach.e.total'),
              value: total === null ? say('bo.none.mark') : w.money(total),
              detail: total === null ? say('bo.rach.e.total.none') : undefined,
            },
            {
              label: say('bo.rach.e.by'),
              value: e?.paymentBy ? w.date(e.paymentBy) : say('bo.none.mark'),
            },
          ]}
        />
        {missing && (
          <RunAnomalies
            anomalies={[
              {
                key: 'nav',
                title: say('bo.rach.e.anomaly', { date: day }),
                detail: say('bo.rach.e.anomaly.detail'),
                blocking: true,
                href: '/fonds',
                action: say('bo.rach.e.anomaly.action'),
              },
            ]}
            linkAs={Link}
            locale={locale}
          />
        )}
        <Region cls="iv-run__table" by="bo83e-apercu">
          <table className="iv-datatable">
            <caption id="bo83e-apercu" className="iv-sr">
              {say('bo.rach.e.table')}
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.rach.col.holder')}</th>
                <th scope="col" className="is-num" style={{ width: 150 }}>
                  {say('bo.rach.p.asked')}
                </th>
                <th scope="col" className="is-num" style={{ width: 130 }}>
                  {say('bo.rach.p.served')}
                </th>
                <th scope="col" className="is-num" style={{ width: 140 }}>
                  {say('bo.rach.e.amount')}
                </th>
                <th scope="col" style={{ width: 180 }}>
                  {say('bo.rach.e.after')}
                </th>
                <th scope="col" style={{ width: 210 }}>
                  {say('bo.rach.e.left')}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const r = l.request
                const d = l.unitDecimals
                return (
                  <tr key={r.id}>
                    <Holder line={l} w={w} />
                    <td className="is-num">
                      {r.kind === 'amount' ? (
                        <AtExecution amount={r.amount} w={w} />
                      ) : (
                        unitsText(r.unitsScaled ?? 0, d, w)
                      )}
                    </td>
                    <td className="is-num">
                      {pending(l) ? (
                        <AtExecution amount={r.amount} w={w} />
                      ) : (
                        unitsText(l.servedScaled, d, w)
                      )}
                    </td>
                    <td className="is-num">
                      {pending(l) ? (
                        // By amount, before its NAV: the amount asked, its share under a cap.
                        w.money(Math.floor(((r.amount ?? 0) * runRatio) / FULL))
                      ) : l.amount === null ? (
                        <span className="iv-muted">{say('bo.rach.e.amount.none')}</span>
                      ) : (
                        w.money(l.amount)
                      )}
                    </td>
                    <td>
                      <Badge tone={OUTCOME_TONES[l.outcome]}>
                        {say(`bo.rach.state.${l.outcome}`)}
                      </Badge>
                    </td>
                    <td>
                      {pending(l) ? (
                        <span className="iv-muted">{say('bo.rach.p.at.execution')}</span>
                      ) : l.remainingScaled > 0 ? (
                        unitsText(l.remainingScaled, d, w)
                      ) : (
                        say('bo.rach.e.left.none')
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">
                  {say(lines.length === 1 ? 'bo.rach.e.total.one' : 'bo.rach.e.total.many', {
                    n: lines.length,
                  })}
                </th>
                <td className="is-num">{unitsAskedText(lines, decimals, w)}</td>
                <td className="is-num">{units(lines.reduce((s, l) => s + l.servedScaled, 0))}</td>
                <td className="is-num">{total === null ? '' : w.money(total)}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </Region>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.rach.e.note', { date: day })}</span>
        </p>
        <AmountNote lines={lines} w={w} />
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.rach.e.note.cap')}</span>
        </p>
        <form action={executeRedemptions} className="iv-run__go">
          <input type="hidden" name="run" value={preview.run?.id ?? ''} />
          <input type="hidden" name="back" value={here} />
          <p id="bo83e-go">
            <Icon name="info" />
            <span>
              {missing
                ? say('bo.rach.e.locked', { date: day })
                : [
                    say('bo.rach.e.warning'),
                    say('bo.rach.e.go.note', { date: day, by: w.date(e?.paymentBy) }),
                  ].join(' ')}
            </span>
          </p>
          {missing ? (
            <button
              type="button"
              className="iv-button iv-button--primary is-locked"
              aria-disabled="true"
              aria-describedby="bo83e-go"
            >
              <Icon name="lock" size="sm" />
              {say('bo.rach.e.go')}
            </button>
          ) : (
            <SubmitOnce className="iv-button iv-button--primary" label={say('bo.rach.e.go')} />
          )}
        </form>
      </div>
    </li>
  )
}

/** « Activer le plafond des rachats » (`BO-83-plafond-motif`): the share served, and the reason. */
function CapDialog({
  fund,
  preview,
  here,
  w,
}: {
  fund: Fund
  preview: RunPreview
  here: string
  w: Words
}) {
  const { say, locale } = w
  const net = preview.netAssets
  const shareBp = net && net.amount > 0 ? Math.round((preview.estimated * FULL) / net.amount) : null
  return (
    <UrlDialog
      close={here}
      title={say('bo.rach.dlg.title')}
      form="bo83-plafond"
      submit={say('bo.rach.cap.set')}
      cancel={say('bo.rach.dlg.keep')}
      needs={{ name: 'reason', missing: say('bo.rach.dlg.reason.missing') }}
      wide
      locale={locale}
    >
      <form id="bo83-plafond" action={setRedemptionCap} className="bo-stack">
        <input type="hidden" name="fund" value={fund.id} />
        <input type="hidden" name="date" value={preview.centralisationDate} />
        <input type="hidden" name="back" value={here} />
        <p>
          {say('bo.rach.dlg.intro', {
            fund: fund.name,
            date: w.date(preview.centralisationDate),
          })}
        </p>
        <dl className="iv-kv">
          <dt>{say('bo.rach.dlg.cap')}</dt>
          <dd>
            {say('bo.rach.dlg.cap.value', {
              rate: bpText(preview.capBp ?? 0, w),
              amount: w.money(preview.capAmount),
            })}
          </dd>
          <dt>{say('bo.rach.dlg.done')}</dt>
          <dd>{w.money(preview.executedThisQuarter)}</dd>
          <dt>{say('bo.rach.dlg.asked')}</dt>
          <dd>
            {shareBp === null
              ? w.money(preview.estimated)
              : say('bo.rach.dlg.asked.value', {
                  amount: w.money(preview.estimated),
                  share: shareBp < 1 ? say('bo.rach.p.share.small.inline') : bpText(shareBp, w),
                })}
          </dd>
          <dt>{say('bo.rach.dlg.ratio')}</dt>
          <dd>
            <b>{bpText(preview.ratioBp, w)}</b> {say('bo.rach.dlg.ratio.value')}
          </dd>
        </dl>
        <TextArea
          name="reason"
          label={say('bo.rach.cap.reason')}
          help={say('bo.rach.dlg.reason.help')}
          rows={3}
          maxLength={500}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.rach.dlg.note')}</span>
        </p>
      </form>
    </UrlDialog>
  )
}

/** « À l'exécution », with « 5 000,00 € demandés » under it (D3 v161 15). */
function AtExecution({ amount, w }: { amount: number | null; w: Words }) {
  return (
    <>
      <span className="iv-muted">{w.say('bo.rach.p.at.execution')}</span>
      <span className="bo-sub">{w.say('bo.rach.p.asked.amount', { amount: w.money(amount) })}</span>
    </>
  )
}

/** How a request by amount is served, under a table that holds one (D3 v161 15). */
function AmountNote({ lines, w }: { lines: RunLine[]; w: Words }) {
  const line = lines.find((l) => l.request.kind === 'amount')
  if (!line) return null
  return (
    <p className="iv-note">
      <Icon name="info" />
      <span>
        {w.say('bo.rach.p.note.amount', {
          rounded: roundedText(line.rounding, line.unitDecimals, w),
        })}
      </span>
    </p>
  )
}

/**
 * Step 2 for a run whose requests are all guided journeys' (D3 v206 `BO-83-parcours-etats`,
 * state 2): the same steps without a choice of fund or date (today), and no cap; « Centraliser
 * maintenant » at its foot. `core` takes it before the fund's calendar for these requests only.
 */
function JourneyCentraliseStep({
  fund,
  preview,
  here,
  w,
}: {
  fund: Fund
  preview: RunPreview
  here: string
  w: Words
}) {
  const { say, locale } = w
  const lines = preview.lines
  const decimals = lines[0]?.unitDecimals ?? fund.shareClasses[0]?.unitDecimals ?? 0
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const classes = [
    ...new Set(
      lines.map((l) => fund.shareClasses.find((c) => c.id === l.request.shareClassId)?.code ?? ''),
    ),
  ].filter(Boolean)
  return (
    <li className="iv-run__step is-current" aria-current="step">
      <div className="iv-run__head">
        <span className="iv-run__num" aria-hidden="true">
          {2}
        </span>
        <h2>
          <span className="iv-sr">{say('bo.cen.step', { n: 2 })}</span>
          {say('bo.rach.j.s2')}
          <span className="iv-sr">{say('bo.cen.state.current')}</span>
        </h2>
        <DemoTag locale={locale} />
      </div>
      <div className="iv-run__body">
        <RunFacts
          facts={[
            {
              label: say('bo.rach.j.fund'),
              value: fund.name,
              detail:
                classes.length === 1
                  ? say('bo.rach.j.class', { code: classes[0] ?? '' })
                  : undefined,
            },
            {
              label: say('bo.rach.j.date'),
              value: say('bo.rach.j.date.value', { date: w.date(today) }),
              detail: say('bo.rach.j.date.sub', { date: w.date(preview.centralisationDate) }),
            },
            { label: say('bo.rach.p.units'), value: unitsAskedText(lines, decimals, w) },
            {
              label: say('bo.rach.p.amount'),
              value: w.money(preview.estimated),
              detail: preview.nav
                ? say('bo.rach.j.amount.sub', {
                    nav: navText(preview.nav.value, w),
                    date: w.date(preview.nav.date),
                  })
                : undefined,
            },
          ]}
        />
        <Region cls="iv-run__table" by="bo83j-apercu">
          <table className="iv-datatable">
            <caption id="bo83j-apercu" className="iv-sr">
              {say('bo.rach.j.table')}
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.rach.col.holder')}</th>
                <th scope="col" style={{ width: 130 }}>
                  {say('bo.rach.p.received')}
                </th>
                <th scope="col" className="is-num" style={{ width: 170 }}>
                  {say('bo.rach.p.asked')}
                </th>
                <th scope="col" className="is-num" style={{ width: 150 }}>
                  {say('bo.rach.p.served')}
                </th>
                <th scope="col" className="is-num" style={{ width: 180 }}>
                  {say('bo.rach.p.estimate')}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const r = line.request
                const d = line.unitDecimals
                return (
                  <tr key={r.id}>
                    <Holder line={line} w={w} journey />
                    <td>
                      <span className="iv-nowrap">{w.date(r.confirmedAt ?? r.requestedAt)}</span>
                    </td>
                    <td className="is-num">
                      {r.kind === 'amount' ? (
                        <AtExecution amount={r.amount} w={w} />
                      ) : (
                        unitsText(r.unitsScaled ?? 0, d, w)
                      )}
                    </td>
                    <td className="is-num">
                      {r.kind === 'amount' ? (
                        <span className="iv-muted">{say('bo.rach.p.at.execution')}</span>
                      ) : (
                        unitsText(line.servedScaled, d, w)
                      )}
                    </td>
                    <td className="is-num">{w.money(line.estimated)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Region>
        <AmountNote lines={lines} w={w} />
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.rach.j.no.cap')}</span>
        </p>
        <form action={centraliseRedemptions} className="iv-run__go">
          <input type="hidden" name="fund" value={fund.id} />
          <input type="hidden" name="date" value={preview.centralisationDate} />
          <input type="hidden" name="back" value={here} />
          <p id="bo83j-go">
            <Icon name="info" />
            <span>{say('bo.rach.j.go.note')}</span>
          </p>
          <SubmitOnce className="iv-button iv-button--primary" label={say('bo.rach.j.go')} />
        </form>
      </div>
    </li>
  )
}

/**
 * Step 3 of a guided journey's run (D3 v206, states 3 and 4): executed at « Valeur liquidative de
 * démonstration », typed in `DemoNavExecute`, with « Rachats à exécuter », its amounts at that value.
 */
function DemoExecuteStep({
  preview,
  here,
  head,
  w,
}: {
  preview: RunPreview
  here: string
  head: ReactNode
  w: Words
}) {
  const { say, locale } = w
  const lines = preview.lines
  const decimals = lines[0]?.unitDecimals ?? 0
  const served = lines.reduce((s, l) => s + l.servedScaled, 0)
  const published = preview.execution?.published ?? null
  return (
    <li className="iv-run__step is-current" aria-current="step">
      {head}
      <div className="iv-run__body">
        <DemoNavExecute
          runId={preview.run?.id ?? ''}
          back={here}
          proposed={published?.value ?? null}
          lines={lines.map((l) => ({
            key: l.request.id,
            holder: <Holder line={l} w={w} journey />,
            servedScaled: l.servedScaled,
            unitDecimals: l.unitDecimals,
            served: unitsText(l.servedScaled, l.unitDecimals, w),
            outcome: (
              <Badge tone={OUTCOME_TONES[l.outcome]}>{say(`bo.rach.state.${l.outcome}`)}</Badge>
            ),
            left:
              l.remainingScaled > 0
                ? unitsText(l.remainingScaled, l.unitDecimals, w)
                : say('bo.rach.e.left.none'),
          }))}
          count={String(lines.length)}
          units={unitsText(served, decimals, w)}
          fundHref={`/fonds/${encodeURIComponent(preview.fundId)}/valeurs-liquidatives`}
          texts={{
            label: say('bo.rach.j.nav'),
            help: published
              ? say('bo.rach.j.nav.help', {
                  nav: navText(published.value, w),
                  date: w.date(published.date),
                })
              : say('bo.rach.j.nav.help.none'),
            error: say('bo.rach.j.nav.error'),
            published: say('bo.rach.j.published'),
            count: say('bo.rach.e.count'),
            units: say('bo.rach.p.served'),
            holder: say('bo.rach.col.holder'),
            amount: say('bo.rach.e.amount'),
            after: say('bo.rach.e.after'),
            left: say('bo.rach.e.left'),
            total: say('bo.rach.e.total'),
            totalNone: say('bo.rach.j.total.none'),
            payment: say('bo.rach.j.payment'),
            paymentValue: say('bo.rach.j.payment.value'),
            paymentSub: say('bo.rach.j.payment.sub'),
            note: say('bo.rach.j.e.note'),
            warning: say('bo.rach.e.warning'),
            locked: say('bo.rach.j.e.locked'),
            go: say('bo.rach.e.go'),
          }}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.rach.j.e.rule')}</span>
        </p>
      </div>
    </li>
  )
}

import { BarChart, ButtonLink, Icon, OwnerBadge, Select } from '@1vest/ui'
import Link from 'next/link'
import { bo, funds as fundsOf } from '../../../lib/core'
import { fundEvent } from '../../../lib/event-reads'
import { amountLabel, parisToday } from '../../../lib/events'
import { quarterOf } from '../../../lib/retro'
import { sayOr, words } from '../../../lib/say'
import {
  eventRows,
  type Owner,
  PERIODS,
  type Period,
  periodDays,
  RETAIL_ROWS,
  retroRows,
  statusRows,
  stuckHref,
} from '../../../lib/steering'
import { FilterForm } from '../_parts/client'
import { one, Page, type Query } from '../_parts/frame'
import { Region } from '../_parts/region'
import { readsEvents } from '../operations/tabs'
import { readsRetro } from '../partenaires/tabs'

export const dynamic = 'force-dynamic'

const CHANNELS = ['advised', 'direct', 'institutional'] as const
const STAFF: Owner[] = ['sales', 'middle_office', 'compliance']
/** The rows « Ce qui est bloqué » always draws, in the journey's order (D3 v215). */
const OWNERS: Owner[] = ['client', 'adviser', 'sales', 'middle_office', 'compliance']
/** « Délais »: the retail statuses of the journey, drawn even with nothing measured. */
const DELAYED = RETAIL_ROWS.filter((s) => s !== 'units_issued' && s !== 'refused_or_cancelled')

/**
 * BO-12 « Pilotage » (D3 v162 `BO-12-pilotage`, lot 10, #576), opened from the work queue: the
 * subscriptions of a period, a fund and a channel, by status, lead time and who they wait on,
 * what they collected; beside them the fund events (BO-82), the files up to date (BO-45) and the
 * retrocessions (BO-84), which `core` serves every staff role here without a client or a firm
 * named, their links shown only to the roles that open those screens. A block whose source is empty
 * says so, one that could not be read too. Every figure is dated.
 */
export default async function Steering({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const today = parisToday()
  const num = (n: number) => new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(n)
  const period = (PERIODS as readonly string[]).includes(one(query.periode) ?? '')
    ? (one(query.periode) as Period)
    : 'mois'
  const fundId = one(query.fonds) ?? ''
  const channel = (CHANNELS as readonly string[]).includes(one(query.canal) ?? '')
    ? (one(query.canal) as string)
    : ''
  const { from, to } = periodDays(period, today)
  const asked: Record<string, string> = { from, to }
  if (fundId) asked.fundId = fundId
  if (channel) asked.channel = channel
  const [figures, funds] = await Promise.all([bo.steering(asked), fundsOf()])
  // Every staff role reads these blocks here (PRD BO-12); their own screens keep their roles.
  const coming = figures?.events ?? null
  const files = figures?.files ?? null
  const retros = figures?.retrocessions ?? null
  const events = readsEvents(w)
  const retroList = readsRetro(w)
  // « Paiement en retard »: who pays late on each late call, and since when (D3 v162).
  const lateOf = new Map(
    await Promise.all(
      (events ? eventRows(coming ?? [], fundId).late : []).map(
        async (e) => [e.id, await fundEvent(e.id)] as const,
      ),
    ),
  )
  const at = figures?.asOf ?? new Date().toISOString()
  const dated = { date: w.date(at), time: w.time(at) }
  const exportQuery = new URLSearchParams({ periode: period })
  if (fundId) exportQuery.set('fonds', fundId)
  if (channel) exportQuery.set('canal', channel)

  const fundOptions = [...funds.values()]
    .map((f) => ({ value: f.id, label: f.name }))
    .sort((a, b) => a.label.localeCompare(b.label, locale))

  return (
    <Page title={say('bo.pil.title')}>
      <Link className="iv-link iv-link--back" href="/">
        <Icon name="chevron-left" />
        {say('bo.pil.back')}
      </Link>
      <div className="bo-head">
        <FilterForm className="bo-filters">
          <Select
            className="bo-pil__period"
            name="periode"
            label={say('bo.pil.filter.period')}
            defaultValue={period}
            options={PERIODS.map((value) => ({
              value,
              label:
                value === 'mois'
                  ? say('bo.pil.period.month', {
                      from: w.date(periodDays('mois', today).from),
                      to: w.date(today),
                    })
                  : say(
                      `bo.pil.period.${value === '30j' ? 'days30' : value === 'annee' ? 'year' : 'quarter'}`,
                    ),
            }))}
            locale={locale}
          />
          <Select
            name="fonds"
            label={say('bo.pil.filter.fund')}
            defaultValue={fundId}
            options={[{ value: '', label: say('bo.pil.filter.fund.all') }, ...fundOptions]}
            locale={locale}
          />
          <Select
            name="canal"
            label={say('bo.pil.filter.channel')}
            defaultValue={channel}
            options={[
              { value: '', label: say('bo.pil.filter.channel.all') },
              ...CHANNELS.map((value) => ({ value, label: say(`bo.pil.channel.${value}`) })),
            ]}
            locale={locale}
          />
        </FilterForm>
        <ButtonLink
          href={`/pilotage/export?${exportQuery.toString()}`}
          variant="secondary"
          icon="download"
        >
          {say('bo.pil.export')}
        </ButtonLink>
      </div>

      {one(query.erreur) === 'export' && (
        <p className="iv-note" role="alert">
          <Icon name="info" />
          <span>{say('bo.pil.exportFailed')}</span>
        </p>
      )}
      {figures === null ? (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.pil.failed')}</span>
        </p>
      ) : (
        <div className="iv-pagecols iv-pagecols--halves">
          <div className="iv-pagecols__main">
            {statusTable({ figures, fundId, channel })}
            <BarChart
              id="p-fonds"
              title={say('bo.pil.fund.caption')}
              note={say('bo.pil.collect.note', { from: w.date(from), to: w.date(to) })}
              single
              bars={figures.collection.byFund.map((f) => ({
                label: f.name,
                value: f.amount,
                display: w.money(f.amount, 'EUR', 0),
              }))}
              labelHeader={say('bo.pil.collect.label.fund')}
              valueHeader={say('bo.pil.collect.value')}
              asOf={
                figures.collection.byFund.length === 0
                  ? say('bo.pil.collect.none', dated)
                  : say('bo.pil.collect.total', {
                      ...dated,
                      total: w.money(
                        figures.collection.byFund.reduce((n, f) => n + f.amount, 0),
                        'EUR',
                        0,
                      ),
                    })
              }
              locale={locale}
            />
            <BarChart
              id="p-canal"
              title={say('bo.pil.channel.caption')}
              note={say('bo.pil.collect.note', { from: w.date(from), to: w.date(to) })}
              single
              bars={figures.collection.byChannel.map((c) => ({
                label: say(`bo.pil.channel.${c.channel}`),
                value: c.amount,
                display: w.money(c.amount, 'EUR', 0),
              }))}
              labelHeader={say('bo.pil.collect.label.channel')}
              valueHeader={say('bo.pil.collect.value')}
              asOf={
                figures.collection.byChannel.find((c) => c.channel === 'institutional')?.amount
                  ? say('bo.pil.asof', dated)
                  : say('bo.pil.collect.noInstitutional', dated)
              }
              locale={locale}
            />
            {eventsTable({ coming, fundId, dated })}
          </div>

          <div className="iv-pagecols__side">
            <BarChart
              id="p-delais"
              title={say('bo.pil.delays.caption')}
              note={say('bo.pil.delays.note')}
              single
              bars={DELAYED.map((status) => {
                const d = figures.delays.find((x) => x.status === status)
                return {
                  label: say(`status.backoffice.${status}`),
                  value: d?.days ?? 0,
                  display: d ? say('bo.pil.days', { n: num(d.days) }) : say('bo.pil.delays.empty'),
                }
              })}
              labelHeader={say('bo.pil.delays.label')}
              valueHeader={say('bo.pil.delays.value')}
              after={
                figures.signatureToUnits && (
                  <dl className="iv-kv bo-pil__kv">
                    <dt>{say('bo.pil.delays.signature')}</dt>
                    <dd>
                      <b>{say('bo.pil.days', { n: num(figures.signatureToUnits.days) })}</b>{' '}
                      {say('bo.pil.delays.median')}
                    </dd>
                  </dl>
                )
              }
              asOf={
                figures.delays.length === 0
                  ? `${say('bo.pil.asof', dated)}. ${say('bo.pil.delays.none')}`
                  : say('bo.pil.asof', dated)
              }
              locale={locale}
            />
            {stuckTable({ figures, dated })}
            {filesBox({ files, dated })}
            {requestsTable({ figures, dated })}
            {retroTable({ list: retros, today, dated })}
          </div>
        </div>
      )}

      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.pil.footnote')}</span>
      </p>
    </Page>
  )

  function statusTable(p: {
    figures: NonNullable<typeof figures>
    fundId: string
    channel: string
  }) {
    const rows = statusRows(p.figures, { fundId: p.fundId, channel: p.channel })
    const group = (key: 'retail' | 'institutional') =>
      rows[key].length === 0 ? null : (
        <>
          <tr>
            <th scope="colgroup" colSpan={3}>
              {say(`bo.pil.status.${key}`)}
            </th>
          </tr>
          {rows[key].map((r) => (
            <tr key={`${key}-${r.status}`}>
              <td>
                <Link className="iv-link" href={r.href}>
                  {r.status === 'refused_or_cancelled'
                    ? say('bo.pil.status.refused_or_cancelled')
                    : say(`status.backoffice.${r.status}`)}
                </Link>
              </td>
              <td className="is-num">{num(r.count)}</td>
              <td className="is-num">{w.money(r.amount, 'EUR', 0)}</td>
            </tr>
          ))}
        </>
      )
    return (
      <Region cls="iv-datatable-wrap" by="p-statuts">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="p-statuts">
            <h2 className="bo-caption-h">{say('bo.pil.status.caption')}</h2>
            <small>{say('bo.pil.status.note', dated)}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.pil.status.col.status')}</th>
              <th scope="col" className="is-num">
                {say('bo.pil.status.col.count')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.pil.status.col.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {p.channel !== 'institutional' && group('retail')}
            {(!p.channel || p.channel === 'institutional') && group('institutional')}
          </tbody>
        </table>
      </Region>
    )
  }

  function eventsTable(p: {
    coming: typeof coming
    fundId: string
    dated: { date: string; time: string }
  }) {
    const { late, coming: next } = eventRows(p.coming ?? [], p.fundId)
    // One line per late payment: its payer and how late (D3 v162).
    const latePayments = late.flatMap((e) =>
      (lateOf.get(e.id)?.entitlements ?? [])
        .filter((x) => x.payment?.late)
        .map((x) => ({ e, holder: x.holder.name ?? '', key: x.id })),
    )
    const lateDays = (due: string) =>
      Math.max(
        1,
        Math.round(
          (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000,
        ),
      )
    const sub = (e: (typeof next)[number]) => {
      const state = say(
        `bo.pil.events.sub.${e.kind}.${e.status === 'confirmed' ? 'confirmed' : 'announced'}`,
      )
      const detail =
        e.status === 'confirmed'
          ? say(e.open === 1 ? 'bo.ev.line.toSend.one' : 'bo.ev.line.toSend', { n: e.open })
          : [
              amountLabel(e, w),
              e.holders === null
                ? ''
                : say(e.holders === 1 ? 'bo.pil.events.holders.one' : 'bo.pil.events.holders', {
                    n: e.holders,
                  }),
            ]
              .filter(Boolean)
              .join(', ')
      return detail ? `${state}. ${detail}` : state
    }
    const row = (e: (typeof late)[number], sub: string, key = e.id) => (
      <tr key={key}>
        <td className="iv-nowrap">{w.date(e.dueDate)}</td>
        <td>
          {events ? (
            <Link className="iv-link" href={`/operations/echeances/${encodeURIComponent(e.id)}`}>
              {e.fund.name}
            </Link>
          ) : (
            e.fund.name
          )}
          <span className="bo-sub">{sub}</span>
        </td>
        <td className="is-num">
          {e.total !== null ? (
            w.money(e.total, e.currency)
          ) : (
            <span className="iv-muted">{amountLabel(e, w)}</span>
          )}
        </td>
      </tr>
    )
    return (
      <Region cls="iv-datatable-wrap" by="p-echeances">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="p-echeances">
            <h2 className="bo-caption-h">{say('bo.pil.events.caption')}</h2>
            <small>
              {say('bo.pil.events.note', p.dated)}
              {events && (
                <>
                  {' '}
                  <Link className="iv-link" href="/operations/echeances">
                    {say('bo.pil.events.link')}
                  </Link>
                </>
              )}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.pil.events.col.date')}</th>
              <th scope="col">{say('bo.pil.events.col.event')}</th>
              <th scope="col" className="is-num">
                {say('bo.pil.events.col.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {(p.coming === null || late.length + next.length === 0) && (
              <tr>
                <td colSpan={3} className="iv-muted">
                  {say(p.coming === null ? 'bo.pil.unavailable' : 'bo.pil.events.none')}
                </td>
              </tr>
            )}
            {late.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={3}>
                  {say('bo.pil.events.late')}
                </th>
              </tr>
            )}
            {late.flatMap((e) => {
              const payers = latePayments.filter((x) => x.e.id === e.id)
              const kind = say(`bo.ev.kind.${e.kind}`)
              // Without its detail, the count the list holds.
              if (payers.length === 0)
                return [
                  row(
                    e,
                    say(e.late === 1 ? 'bo.pil.events.late.line' : 'bo.pil.events.late.lines', {
                      kind,
                      n: e.late,
                    }),
                  ),
                ]
              const n = lateDays(e.dueDate)
              return payers.map((x) =>
                row(
                  e,
                  say(n === 1 ? 'bo.pil.events.late.payer.one' : 'bo.pil.events.late.payer', {
                    kind,
                    holder: x.holder,
                    n,
                  }),
                  x.key,
                ),
              )
            })}
            {next.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={3}>
                  {say('bo.pil.events.coming')}
                </th>
              </tr>
            )}
            {next.map((e) => row(e, sub(e)))}
          </tbody>
        </table>
      </Region>
    )
  }

  function stuckTable(p: {
    figures: NonNullable<typeof figures>
    dated: { date: string; time: string }
  }) {
    return (
      <Region cls="iv-datatable-wrap" by="p-bloque">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="p-bloque">
            <h2 className="bo-caption-h">{say('bo.pil.stuck.caption')}</h2>
            <small>{say('bo.pil.stuck.note', p.dated)}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.pil.stuck.col.owner')}</th>
              <th scope="col" className="is-num">
                {say('bo.pil.stuck.col.count')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.pil.stuck.col.oldest')}
              </th>
              <th scope="col">
                <span className="iv-sr">{say('bo.pil.stuck.col.open')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {OWNERS.flatMap((owner) => {
              const r = p.figures.stuck.find((s) => s.owner === owner) ?? {
                count: 0,
                oldestDays: null,
              }
              return [
                <tr key={owner}>
                  <td>
                    <OwnerBadge
                      owner="other"
                      label={say(`bo.pil.owner.${owner}`)}
                      icon={STAFF.includes(owner) ? 'entity' : 'person'}
                      locale={locale}
                    />
                  </td>
                  <td className="is-num">{num(r.count)}</td>
                  <td className="is-num">
                    {r.oldestDays === null ? (
                      <>
                        <span aria-hidden="true">{say('bo.pil.delays.empty')}</span>
                        <span className="iv-sr">{say('bo.pil.stuck.noneOldest')}</span>
                      </>
                    ) : (
                      say('bo.pil.days', { n: num(r.oldestDays) })
                    )}
                  </td>
                  <td className="is-num">
                    {r.count > 0 && (
                      <Link className="iv-link" href={stuckHref(owner)}>
                        {say('bo.pil.stuck.open')}
                      </Link>
                    )}
                  </td>
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </Region>
    )
  }

  function filesBox(p: { files: typeof files; dated: { date: string; time: string } }) {
    const { count, total } = p.files?.upToDate ?? { count: 0, total: 0 }
    const pct = total > 0 ? Math.round((count / total) * 100) : 0
    const soon = p.files ? p.files.byReviewDate.within30Days + p.files.byReviewDate.within90Days : 0
    const late = p.files?.byReviewDate.overdue ?? 0
    const n = (k: number) =>
      say(k === 1 ? 'bo.pil.files.count.one' : 'bo.pil.files.count', { n: k })
    return (
      <section className="iv-box" aria-labelledby="p-dossiers">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="p-dossiers">
            {say('bo.pil.files.title')}
          </h2>
        </div>
        <div className="bo-stack">
          {p.files === null ? (
            <p className="iv-muted">{say('bo.pil.unavailable')}</p>
          ) : total === 0 ? (
            <p className="iv-muted">{say('bo.pil.files.none')}</p>
          ) : (
            <>
              <p>
                <span className="iv-t-title-1">{say('bo.pil.files.pct', { pct })}</span>{' '}
                <span className="iv-muted">{say('bo.pil.files.share', { count, total })}</span>
              </p>
              <span
                className="iv-progress bo-fill"
                role="img"
                aria-label={say('bo.pil.files.bar', { pct })}
              >
                <span style={{ width: `${pct}%` }} />
              </span>
              <dl className="iv-kv bo-pil__kv">
                <dt>{say('bo.pil.files.soon')}</dt>
                <dd>{n(soon)}</dd>
                <dt>{say('bo.pil.files.late')}</dt>
                <dd>{n(late)}</dd>
              </dl>
            </>
          )}
          <p className="iv-note">
            <Icon name="clock" />
            <span>{say('bo.pil.files.source', p.dated)}</span>
          </p>
        </div>
      </section>
    )
  }

  function requestsTable(p: {
    figures: NonNullable<typeof figures>
    dated: { date: string; time: string }
  }) {
    const mean = p.figures.requests.perSubscription
    return (
      <Region cls="iv-datatable-wrap" by="p-demandes">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="p-demandes">
            <h2 className="bo-caption-h">{say('bo.pil.requests.caption')}</h2>
            <small>
              {mean === null
                ? say('bo.pil.requests.note.none', p.dated)
                : say('bo.pil.requests.note', { ...p.dated, mean: num(mean) })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.pil.requests.col.reason')}</th>
              <th scope="col" className="is-num">
                {say('bo.pil.requests.col.count')}
              </th>
            </tr>
          </thead>
          <tbody>
            {p.figures.requests.reasons.length === 0 && (
              <tr>
                <td colSpan={2} className="iv-muted">
                  {say('bo.pil.requests.empty')}
                </td>
              </tr>
            )}
            {p.figures.requests.reasons.map((r) => (
              <tr key={r.code}>
                <td>{sayOr(say, `bo.pil.reason.${r.code}`, 'bo.pil.reason.other')}</td>
                <td className="is-num">{num(r.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
    )
  }

  function retroTable(p: {
    list: typeof retros
    today: string
    dated: { date: string; time: string }
  }) {
    const run = p.list?.period ? { period: p.list.period } : null
    const facts = retroRows(p.list, p.today)
    const age = (days: number | null) =>
      days === null ? '' : say(days === 1 ? 'bo.pil.retro.day' : 'bo.pil.retro.days', { n: days })
    return (
      <Region cls="iv-datatable-wrap" by="p-retro">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="p-retro">
            <h2 className="bo-caption-h">{say('bo.pil.retro.caption')}</h2>
            <small>
              {p.list === null
                ? say('bo.pil.unavailable')
                : run
                  ? say('bo.pil.retro.note', {
                      ...p.dated,
                      quarter: quarterOf(run.period.start, w),
                    })
                  : say('bo.pil.retro.none')}
              {retroList && (
                <>
                  {' '}
                  <Link className="iv-link" href="/partenaires/retrocessions">
                    {say('bo.pil.retro.link')}
                  </Link>
                </>
              )}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.pil.retro.col.state')}</th>
              <th scope="col" className="is-num">
                {say('bo.pil.retro.col.count')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.pil.retro.col.amount')}
              </th>
              <th scope="col">{say('bo.pil.retro.col.age')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                {say('bo.pil.retro.due')}
                <span className="bo-sub">{say('bo.pil.retro.due.sub')}</span>
              </td>
              <td className="is-num">{num(facts.due.count)}</td>
              <td className="is-num">{w.money(facts.due.amount)}</td>
              <td>{age(facts.due.days)}</td>
            </tr>
            <tr>
              <td>
                {say('bo.pil.retro.held')}
                <span className="bo-sub">{say('bo.pil.retro.held.sub')}</span>
              </td>
              <td className="is-num">{num(facts.held.count)}</td>
              <td className="is-num">{w.money(facts.held.amount)}</td>
              <td>{age(facts.held.days)}</td>
            </tr>
            <tr>
              <td>{say('bo.pil.retro.paid')}</td>
              <td className="is-num">{num(facts.paid.count)}</td>
              <td className="is-num">{w.money(facts.paid.amount)}</td>
              <td>
                {facts.paid.last && (
                  <span className="iv-muted">
                    {say('bo.pil.retro.paid.on', { date: w.date(facts.paid.last) })}
                  </span>
                )}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{say('bo.pil.retro.issued')}</th>
              <td className="is-num">{num(facts.issued.count)}</td>
              <td className="is-num">{w.money(facts.issued.amount)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Region>
    )
  }
}

import {
  EmptyState,
  Icon,
  RunAnomalies,
  type RunAnomaly,
  RunFacts,
  Select,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import {
  funds as allFunds,
  allSubscriptions,
  bo,
  type CentralisationPreview,
  type Subscription,
} from '../../../../lib/core'
import { short, type Words, words } from '../../../../lib/say'
import { adviserOf, channelWords } from '../../../../lib/subjects'
import { SubmitOnce } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { centralise } from '../../actions'
import { OpsTabs } from '../tabs'

export const dynamic = 'force-dynamic'

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Units as published, with the class's decimals and no trailing zero (« 252,35 »). */
const units = (scaled: number, decimals: number, w: Words) =>
  new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: decimals,
  }).format(scaled / 10 ** decimals)

/** A NAV as published (« 158.510000 »), with its significant decimals, two at least. */
const navWords = (value: string, currency: string, w: Words) => {
  const decimals = Math.max(2, (value.split('.')[1] ?? '').replace(/0+$/, '').length)
  return w.money(Number(value) * 100, currency, decimals)
}

/**
 * BO-81, centralisation (D3 v92, `BO-81-centralisation`, `BO-81-vl-manquante`): choose a share
 * class and its dealing date, read the preview `core` computes as the run would, then run it.
 * The preview is the confirmation (RunLayout, D0 v47): no dialog, nothing to undo after.
 */
export default async function Centralisation({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const [subs, fundsById, runs] = await Promise.all([
    allSubscriptions(),
    allFunds(),
    bo.centralisations(),
  ])
  const all = subs ?? []
  const toCheck = all.filter(
    (s) => (s.funds?.toCheck ?? 0) > 0 || s.payment?.status === 'mismatch',
  ).length
  // The classes with paid orders waiting for their units, the most first.
  const funded = new Map<string, number>()
  for (const s of all)
    if (s.status === 'funded' && s.shareClassId)
      funded.set(s.shareClassId, (funded.get(s.shareClassId) ?? 0) + 1)
  const classes = [...fundsById.values()]
    .flatMap((fund) => fund.shareClasses.map((cls) => ({ fund, cls, n: funded.get(cls.id) ?? 0 })))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n)
  const editing = one(query.modifier) === '1'
  const asked = one(query.part)
  const chosen =
    classes.find((c) => c.cls.id === asked) ??
    (!asked && classes.length === 1 ? classes[0] : undefined)
  const date = one(query.date)
  const cutOff = chosen ? (date && DAY.test(date) ? date : (chosen.cls.nav?.date ?? '')) : ''
  const preview =
    chosen && cutOff && !editing ? await bo.centralisationPreview(chosen.cls.id, cutOff) : null
  const here = chosen
    ? `/operations/centralisation?part=${chosen.cls.id}&date=${cutOff}`
    : '/operations/centralisation'
  const className = (fund: { name: string }, code: string) =>
    say('bo.fund.class', { fund: fund.name, class: code })

  return (
    <Page>
      <Outcome query={query} w={w} />
      <OpsTabs current="cen" toCheck={toCheck} w={w} />
      {classes.length === 0 && !preview ? (
        <div className="iv-box">
          <EmptyState title={say('bo.cen.none.title')}>{say('bo.cen.none.text')}</EmptyState>
        </div>
      ) : (
        <ol className="iv-run" aria-label={say('bo.cen.run')}>
          {chosen && preview && !editing ? (
            <li className="iv-run__step is-done">
              <div className="iv-run__head">
                <span className="iv-run__num" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <h2>
                  <span className="iv-sr">{say('bo.cen.step', { n: 1 })}</span>
                  {say('bo.cen.choose')}
                  <span className="iv-sr">{say('bo.cen.state.done')}</span>
                </h2>
                <Link
                  className="iv-button iv-button--tertiary iv-button--sm"
                  href={`${here}&modifier=1`}
                >
                  {say('bo.cen.edit')}
                  <span className="iv-sr">{say('bo.cen.edit.what')}</span>
                </Link>
                <p className="iv-run__summary">
                  {say('bo.cen.summary', {
                    fund: className(preview.fund, preview.shareClass.code),
                    date: w.date(preview.cutOffDate),
                  })}
                </p>
              </div>
            </li>
          ) : (
            <li className="iv-run__step is-current" aria-current="step">
              <div className="iv-run__head">
                <span className="iv-run__num" aria-hidden="true">
                  {1}
                </span>
                <h2>
                  <span className="iv-sr">{say('bo.cen.step', { n: 1 })}</span>
                  {say('bo.cen.choose')}
                  <span className="iv-sr">{say('bo.cen.state.current')}</span>
                </h2>
              </div>
              <div className="iv-run__body">
                <form action="/operations/centralisation" className="bo-stack">
                  <div className="iv-run__fields">
                    <Select
                      name="part"
                      label={say('bo.cen.class')}
                      required
                      defaultValue={chosen?.cls.id ?? ''}
                      placeholder={say('bo.compose.choose')}
                      options={[
                        ...classes.map((c) => ({
                          value: c.cls.id,
                          label: say(c.n === 1 ? 'bo.cen.class.one' : 'bo.cen.class.many', {
                            fund: className(c.fund, c.cls.code),
                            n: c.n,
                          }),
                        })),
                      ]}
                      locale={locale}
                    />
                    <TextField
                      name="date"
                      type="date"
                      label={say('bo.cen.date')}
                      help={say('bo.cen.date.help')}
                      defaultValue={cutOff}
                      optional
                      locale={locale}
                    />
                  </div>
                  <div>
                    <button type="submit" className="iv-button iv-button--secondary">
                      {say('bo.cen.see')}
                    </button>
                  </div>
                </form>
              </div>
            </li>
          )}
          <PreviewStep
            preview={editing ? null : preview}
            missing={!!chosen && !!cutOff && !editing && !preview}
            subs={all}
            w={w}
          />
          <GoStep preview={editing ? null : preview} back={here} w={w} />
        </ol>
      )}
      <Region cls="iv-datatable-wrap" by="bo81-runs">
        <table className="iv-datatable">
          <caption id="bo81-runs">{say('bo.cen.runs')}</caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.cen.runs.when')}</th>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.cen.runs.by')}
              </th>
              <th scope="col" className="is-num" style={{ width: 150 }}>
                {say('bo.cen.runs.count')}
              </th>
              <th scope="col" className="is-num" style={{ width: 170 }}>
                {say('bo.cen.col.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {(runs?.items ?? []).length === 0 && (
              <tr>
                <td colSpan={4}>{say(runs ? 'bo.cen.runs.none' : 'bo.unavailable')}</td>
              </tr>
            )}
            {(runs?.items ?? []).map((r) => (
              <tr key={r.id}>
                <th scope="row" className="iv-datatable__rowhead">
                  {w.dateTime(r.runAt)}
                  <small>
                    {say('bo.cen.summary.short', {
                      fund: className(r.fund, r.shareClass.code),
                      date: w.date(r.cutOffDate),
                    })}
                  </small>
                </th>
                <td>{short(r.runBy.name)}</td>
                <td className="is-num">{r.totals.count}</td>
                <td className="is-num">{w.money(r.totals.amount, r.totals.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
    </Page>
  )
}

async function PreviewStep({
  preview,
  missing,
  subs,
  w,
}: {
  preview: CentralisationPreview | null
  /** A choice was made, and `core` gave no preview for it. */
  missing: boolean
  subs: Subscription[]
  w: Words
}) {
  const { say, locale } = w
  const head = (state: 'current' | 'todo') => (
    <div className="iv-run__head">
      <span className="iv-run__num" aria-hidden="true">
        {2}
      </span>
      <h2>
        <span className="iv-sr">{say('bo.cen.step', { n: 2 })}</span>
        {say('bo.cen.preview')}
        <span className="iv-sr">{say(`bo.cen.state.${state}`)}</span>
      </h2>
    </div>
  )
  if (!preview)
    return (
      <li className="iv-run__step is-todo">
        {head('todo')}
        {missing && (
          <div className="iv-run__body">
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.cen.preview.unavailable')}</span>
            </p>
          </div>
        )}
      </li>
    )
  const cls = preview.shareClass
  const cur = cls.currency
  const day = w.date(preview.cutOffDate)
  const noNav = preview.blocking.includes('no_published_nav')
  const ready = preview.lines.filter((l) => l.state === 'ready')
  const byId = new Map(subs.map((s) => [s.id, s]))
  const fund = (await allFunds()).get(preview.fund.id)
  // The day each order's money was matched: its last matched payment.
  const matched = new Map(
    await Promise.all(
      ready.map(
        async (l) =>
          [
            l.subscriptionId,
            ((await bo.payments(l.subscriptionId)) ?? [])
              .map((p) => p.matchedAt ?? '')
              .filter(Boolean)
              .sort()
              .at(-1) ?? null,
          ] as const,
      ),
    ),
  )
  const firms = new Map(
    await Promise.all(
      ready.map(async (l) => {
        const s = byId.get(l.subscriptionId)
        return [l.subscriptionId, s ? (await adviserOf(s)).firm : null] as const
      }),
    ),
  )
  const waitingFunds = subs.filter(
    (s) => s.shareClassId === cls.id && s.status === 'approved',
  ).length
  const anomalies: RunAnomaly[] = [
    ...(noNav
      ? [
          {
            key: 'nav',
            title: say('bo.cen.nav.missing.title', { date: day }),
            detail: say('bo.cen.nav.missing.detail'),
            blocking: true,
            href: '/fonds',
            action: say('bo.cen.nav.missing.action'),
          },
        ]
      : []),
    ...preview.lines
      .filter((l) => l.state !== 'ready')
      .map((l) => ({
        key: l.subscriptionId,
        title:
          l.state === 'held'
            ? say('bo.cen.held.title', {
                name: l.holderName ?? l.reference,
                gate: say(`bo.cen.gate.${l.gate ?? 'investor_file'}`),
              })
            : say('bo.cen.withdrawal.title', {
                name: l.holderName ?? l.reference,
                date: w.date(l.withdrawalEndsAt),
              }),
        detail: say('bo.cen.left.detail'),
        href: `/souscriptions/${l.subscriptionId}`,
        action: say('bo.cen.see.order'),
      })),
  ]
  const num = (scaled: number | null) =>
    scaled === null ? null : units(scaled, cls.unitDecimals, w)
  return (
    <li className="iv-run__step is-current" aria-current="step">
      {head('current')}
      <div className="iv-run__body">
        <RunFacts
          facts={[
            { label: say('bo.cen.fact.count'), value: String(preview.totals.count) },
            {
              label: say('bo.cen.fact.nav', { date: day }),
              value: preview.nav ? navWords(preview.nav.value, cur, w) : say('bo.cen.nav.none'),
            },
            { label: say('bo.cen.fact.amount'), value: w.money(preview.totals.amount, cur) },
            {
              label: say('bo.cen.fact.units'),
              value:
                preview.totals.unitsScaled === null ? (
                  <>
                    <span aria-hidden="true">{say('bo.none.mark')}</span>
                    <span className="iv-sr">{say('bo.cen.units.none')}</span>
                  </>
                ) : (
                  num(preview.totals.unitsScaled)
                ),
            },
            ...(preview.totals.remainder === null
              ? []
              : [
                  {
                    label: say('bo.cen.fact.remainder'),
                    value: w.money(preview.totals.remainder, cur),
                  },
                ]),
          ]}
        />
        {anomalies.length > 0 && (
          <RunAnomalies anomalies={anomalies} linkAs={Link} locale={locale} />
        )}
        {ready.length > 0 && (
          <Region cls="iv-run__table" by="bo81-preview">
            <table className="iv-datatable">
              <caption id="bo81-preview" className="iv-sr">
                {say('bo.cen.fact.count')}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('bo.cen.col.who')}</th>
                  <th scope="col" style={{ width: 220 }}>
                    {say('bo.cen.col.matched')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 170 }}>
                    {say('bo.cen.col.amount')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 150 }}>
                    {say('bo.cen.col.units')}
                  </th>
                  <th scope="col" className="is-num" style={{ width: 150 }}>
                    {say('bo.cen.col.remainder')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ready.map((l) => {
                  const s = byId.get(l.subscriptionId)
                  return (
                    <tr key={l.subscriptionId}>
                      <th scope="row" className="iv-datatable__rowhead">
                        {l.holderName ?? l.reference}
                        <small>
                          <Link className="iv-link" href={`/souscriptions/${l.subscriptionId}`}>
                            {l.reference}
                          </Link>
                          {s && ` · ${channelWords(s, w, firms.get(l.subscriptionId))}`}
                        </small>
                      </th>
                      <td>
                        <span className="iv-nowrap">
                          {w.date(matched.get(l.subscriptionId) ?? null)}
                        </span>
                      </td>
                      <td className="is-num">{w.money(l.amount, l.currency)}</td>
                      <td className="is-num">
                        {num(l.unitsScaled) ?? (
                          <span className="iv-muted">{say('bo.cen.units.none')}</span>
                        )}
                      </td>
                      <td className="is-num">
                        {l.remainder === null ? (
                          <span className="iv-muted">{say('bo.cen.remainder.none')}</span>
                        ) : (
                          w.money(l.remainder, l.currency)
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    {say(ready.length === 1 ? 'bo.cen.total.one' : 'bo.cen.total.many', {
                      n: ready.length,
                    })}
                  </th>
                  <td />
                  <td className="is-num">{w.money(preview.totals.amount, cur)}</td>
                  <td className="is-num">{num(preview.totals.unitsScaled)}</td>
                  <td className="is-num">
                    {preview.totals.remainder === null
                      ? ''
                      : w.money(preview.totals.remainder, cur)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </Region>
        )}
        {ready.length === 0 && <p className="iv-note">{say('bo.cen.ready.none')}</p>}
        <p className="iv-note">
          <Icon name="info" />
          <span>{say(noNav ? 'bo.cen.note.nonav' : 'bo.cen.note.units')}</span>
        </p>
        <p className="iv-note">
          <Icon name="info" />
          <span>
            {[
              waitingFunds > 0
                ? say(waitingFunds === 1 ? 'bo.cen.waiting.one' : 'bo.cen.waiting.many', {
                    n: waitingFunds,
                  })
                : '',
              say(fund?.isEltif ? 'bo.cen.eltif' : 'bo.cen.eltif.not'),
            ]
              .filter(Boolean)
              .join(' ')}
          </span>
        </p>
      </div>
    </li>
  )
}

function GoStep({
  preview,
  back,
  w,
}: {
  preview: CentralisationPreview | null
  back: string
  w: Words
}) {
  const { say } = w
  const blocked = !preview || preview.blocking.length > 0
  const empty = !!preview && preview.totals.count === 0
  const locked = blocked || empty
  const state = !preview ? 'todo' : locked ? 'todo' : 'ready'
  return (
    <li className={`iv-run__step is-${state}`}>
      <div className="iv-run__head">
        <span className="iv-run__num" aria-hidden="true">
          {3}
        </span>
        <h2>
          <span className="iv-sr">{say('bo.cen.step', { n: 3 })}</span>
          {say('bo.cen.go')}
          <span className="iv-sr">{say(`bo.cen.state.${state}`)}</span>
        </h2>
      </div>
      {preview && (
        <div className="iv-run__body">
          <form action={centralise} className="iv-run__go">
            <input type="hidden" name="shareClass" value={preview.shareClass.id} />
            <input type="hidden" name="cutOff" value={preview.cutOffDate} />
            <input type="hidden" name="back" value={back} />
            <p id="bo81-go">
              <Icon name="info" />
              <span>
                {blocked
                  ? say('bo.cen.locked.nav', { date: w.date(preview.cutOffDate) })
                  : empty
                    ? say('bo.cen.locked.empty')
                    : say('bo.cen.warning')}
              </span>
            </p>
            {locked ? (
              <button
                type="button"
                className="iv-button iv-button--primary is-locked"
                aria-disabled="true"
                aria-describedby="bo81-go"
              >
                <Icon name="lock" size="sm" />
                {say('bo.cen.go.action')}
              </button>
            ) : (
              <SubmitOnce
                className="iv-button iv-button--primary"
                label={say('bo.cen.go.action')}
              />
            )}
          </form>
        </div>
      )}
    </li>
  )
}

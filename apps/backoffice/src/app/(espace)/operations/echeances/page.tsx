import { Check, DemoTag, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { allSubscriptions } from '../../../../lib/core'
import { fundEvents } from '../../../../lib/event-reads'
import {
  amountLabel,
  classLabel,
  type EventKind,
  type EventStatus,
  type FundEvent,
  KINDS,
  nameOf,
  parisToday,
  STATUSES,
  stateLine,
  toneOf,
} from '../../../../lib/events'
import { short, type Words, words } from '../../../../lib/say'
import { FilterForm } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { OpsTabs } from '../tabs'
import './events.css'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Échéances des fonds » (D3 v145 `BO-82-echeances`, lot 7, #439): the events ongoing and
 * coming, soonest first, then the past ones, latest first; « Fonds », « Nature », « État » and
 * « Paiement en retard » keep some of them. Each opens its page; an announced distribution or
 * call opens on its confirmation.
 */
export default async function Events({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const [coming, past, subs] = await Promise.all([
    fundEvents('coming'),
    fundEvents('past'),
    allSubscriptions(),
  ])
  const toCheck = (subs ?? []).filter(
    (s) => (s.funds?.toCheck ?? 0) > 0 || s.payment?.status === 'mismatch',
  ).length
  const all = [...(coming ?? []), ...(past ?? [])]
  // « Fonds » offers the funds that have events, by name.
  const funds = [...new Map(all.map((e) => [e.fund.id, e.fund.name])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], locale),
  )
  const fund = one(query.fonds) ?? ''
  const kind = (KINDS as readonly string[]).includes(one(query.nature) ?? '')
    ? (one(query.nature) as EventKind)
    : ''
  const state = (STATUSES as readonly string[]).includes(one(query.etat) ?? '')
    ? (one(query.etat) as EventStatus)
    : ''
  const late = one(query.retard) === '1'
  const keep = (e: FundEvent) =>
    (!fund || e.fund.id === fund) &&
    (!kind || e.kind === kind) &&
    (!state || e.status === state) &&
    (!late || e.late > 0)
  const ongoing = (coming ?? []).filter(keep)
  const ended = (past ?? []).filter(keep)
  const failed = coming === null || past === null
  const today = parisToday()
  return (
    <Page>
      <Outcome query={query} w={w} />
      <OpsTabs current="ech" toCheck={toCheck} w={w} />
      <div className="bo-head">
        <FilterForm className="bo-filters">
          <Select
            className="bo-ev__fund"
            name="fonds"
            label={say('bo.ev.filter.fund')}
            defaultValue={fund}
            options={[
              { value: '', label: say('bo.ev.filter.fund.all') },
              ...funds.map(([id, name]) => ({ value: id, label: name })),
            ]}
            locale={locale}
          />
          <Select
            name="nature"
            label={say('bo.ev.filter.kind')}
            defaultValue={kind}
            options={[
              { value: '', label: say('bo.ev.filter.kind.all') },
              ...KINDS.map((k) => ({ value: k, label: say(`bo.ev.kind.${k}`) })),
            ]}
            locale={locale}
          />
          <Select
            name="etat"
            label={say('bo.ev.filter.state')}
            defaultValue={state}
            options={[
              { value: '', label: say('bo.ev.filter.state.all') },
              ...STATUSES.map((s) => ({ value: s, label: say(`bo.ev.status.${s}`) })),
            ]}
            locale={locale}
          />
          <Check name="retard" value="1" defaultChecked={late} label={say('bo.ev.filter.late')} />
        </FilterForm>
        <Link
          className="iv-button iv-button--primary bo-ev__announce"
          href="/operations/echeances/annoncer"
        >
          {say('bo.ev.announce')}
        </Link>
      </div>
      <Region cls="iv-datatable-wrap" by="bo82-liste">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo82-liste">
            {say('bo.ev.list.caption')}
            <small>{say('bo.ev.list.note', { at: w.dateTime(new Date().toISOString()) })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 100 }}>
                {say('bo.ev.col.date')}
              </th>
              <th scope="col">{say('bo.ev.col.fund')}</th>
              <th scope="col" style={{ width: 130 }}>
                {say('bo.ev.col.kind')}
              </th>
              <th scope="col" style={{ width: 178 }}>
                {say('bo.ev.col.amount')}
              </th>
              <th scope="col" className="is-num" style={{ width: 76 }}>
                {say('bo.ev.col.holders')}
              </th>
              <th scope="col" style={{ width: 206 }}>
                {say('bo.ev.col.state')}
              </th>
              <th scope="col" style={{ width: 88 }}>
                <span className="iv-sr">{say('bo.ev.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {failed && (
              <tr>
                <td colSpan={7}>{say('bo.ev.unavailable')}</td>
              </tr>
            )}
            {!failed && ongoing.length === 0 && ended.length === 0 && (
              <tr>
                <td colSpan={7}>{say('bo.ev.none')}</td>
              </tr>
            )}
            {ongoing.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={7}>
                  {say('bo.ev.group.coming')}
                </th>
              </tr>
            )}
            {ongoing.map((e) => (
              <Line key={e.id} e={e} today={today} w={w} />
            ))}
            {ended.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={7}>
                  {say('bo.ev.group.past')}
                </th>
              </tr>
            )}
            {ended.map((e) => (
              <Line key={e.id} e={e} today={today} w={w} />
            ))}
          </tbody>
        </table>
      </Region>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.ev.list.foot')}</span>
      </p>
    </Page>
  )
}

function Line({ e, today, w }: { e: FundEvent; today: string; w: Words }) {
  const { say, locale } = w
  const line = stateLine(e, today, w, short)
  // An announced distribution or call waits on its amount: the row's action is « Confirmer ».
  const toConfirm = e.status === 'announced' && e.kind !== 'assembly'
  return (
    <tr>
      <td className="iv-nowrap">{w.date(e.dueDate)}</td>
      <td>
        <b>{e.fund.name}</b>
        <span className="bo-sub">
          {classLabel(e, w)} {e.example && <DemoTag locale={locale} />}
        </span>
      </td>
      <td>{say(`bo.ev.kind.${e.kind}`)}</td>
      <td>
        {e.kind === 'assembly' ? (
          <span className="iv-muted">{amountLabel(e, w)}</span>
        ) : (
          amountLabel(e, w)
        )}
      </td>
      <td className="is-num">{e.concerned}</td>
      <td>
        <span className={`iv-badge ${toneOf(e.status)}`.trim()}>
          {say(`bo.ev.status.${e.status}`)}
        </span>
        {line && <span className="bo-sub">{line}</span>}
      </td>
      <td className="iv-nowrap">
        <Link
          className="iv-button iv-button--tertiary iv-button--sm"
          href={`/operations/echeances/${encodeURIComponent(e.id)}`}
        >
          {say(toConfirm ? 'bo.ev.confirm' : 'bo.ev.open')}
          <span className="iv-sr">{nameOf(e, w)}</span>
        </Link>
      </td>
    </tr>
  )
}

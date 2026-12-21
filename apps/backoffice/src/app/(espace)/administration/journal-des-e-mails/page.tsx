import './mails.css'
import { Badge, DateRangeField, Icon, Select, StatusBanner } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { bo } from '../../../../lib/core'
import {
  logView,
  type MailLine,
  one as one_,
  ordinal,
  PERIODS,
  type Period,
  periodOf,
  periodStart,
  readAll,
  reasonKey,
  recipientSub,
  STATES,
  TONE,
  typedRange,
} from '../../../../lib/mails'
import { type Words, words } from '../../../../lib/say'
import { FilterForm, Pager, RecordTabs } from '../../_parts/client'
import { one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { adminTabs, readsMails } from '../tabs'

export const dynamic = 'force-dynamic'

const PER_PAGE = 25
/** Pages of `core` read at most: 500 e-mails, more than 30 days of the demonstration. */
const MOST_PAGES = 5

/** « En attente d'envoi » after a passing failure: what failed, when, and the next try. */
function Retry({ line, w }: { line: MailLine; w: Words }) {
  const { say, locale } = w
  const retry = line.retry
  if (!retry) return null
  const what = say(`bo.mails.retry.what.${line.lastError}`) || say('bo.mails.retry.what.other')
  const n = ordinal(retry.attempt, locale, say)
  const [before, after] = say('bo.mails.retry', {
    what,
    time: w.time(retry.failedAt),
    next: w.time(retry.nextAt),
    of: retry.of,
    ordinal: '\u0000',
  }).split('\u0000')
  return (
    <span className="bo-sub">
      {before}
      {n.n}
      {n.raised ? <sup>{n.end}</sup> : n.end}
      {after}
    </span>
  )
}

function State({ line, w }: { line: MailLine; w: Words }) {
  const { say } = w
  return (
    <>
      <Badge tone={TONE[line.status]}>{say(`bo.mails.state.${line.status}`)}</Badge>
      {line.status === 'failed' && <span className="bo-sub">{say(reasonKey(line.lastError))}</span>}
      {line.status === 'pending' && <Retry line={line} w={w} />}
      {line.status === 'kept' && line.run && (
        <span className="bo-sub">
          {say(line.run.file ? 'bo.mails.kept.run' : 'bo.mails.kept.run.nofile', {
            journey: line.run.journey,
          })}
        </span>
      )}
    </>
  )
}

/**
 * BO-92 « Journal des e-mails » (D3 v92 `BO-92-emails`, v116 `-attente`, `-retenu`, `-periode`,
 * `-periode-liste`): the e-mails of the application, newest first, read only, for the
 * administrator and the middle office. Filters by recipient's name, state and period are read by
 * the server from the address; `core` keeps the name and the period, the state is kept here so
 * that « Les e-mails sont retenus » reads the newest e-mail whatever the state chosen.
 */
export default async function MailLog({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!readsMails(w)) notFound()
  const f = {
    destinataire: (one(query.destinataire) ?? '').trim(),
    etat: one(query.etat) ?? '',
    periode: periodOf(one(query.periode)),
    du: one(query.du) ?? '',
    au: one(query.au) ?? '',
  }
  const range = f.periode === 'autre' ? typedRange(f.du, f.au) : null
  const since = range ? range.since : periodStart(f.periode as Exclude<Period, 'autre'>)
  const ask: Record<string, string> = {}
  if (since) ask.since = since.toISOString()
  if (range?.until) ask.until = range.until.toISOString()
  if (f.destinataire) ask.recipient = f.destinataire
  const read = await readAll(bo.outbox, ask, MOST_PAGES)
  const all = read?.items ?? []
  const { lines, held, none } = logView(all, f)
  const pages = Math.max(1, Math.ceil(lines.length / PER_PAGE))
  const current = Math.min(pages, Math.max(1, Number(one(query.page)) || 1))
  const page = lines.slice((current - 1) * PER_PAGE, current * PER_PAGE)
  const kept = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    if (value && k !== 'page') kept.set(k, value)
  }
  const day = (d: string | null) => (d ? w.date(`${d}T12:00:00Z`) : '')
  const when =
    f.periode !== 'autre'
      ? say(`bo.mails.when.${f.periode}`)
      : range?.since && range.until
        ? say('bo.mails.when.range', { from: day(range.start), to: day(range.end) })
        : range?.since
          ? say('bo.mails.when.from', { from: day(range.start) })
          : range?.until
            ? say('bo.mails.when.to', { to: day(range.end) })
            : say('bo.mails.when.all')
  const count = say(one_(lines.length, locale) ? 'bo.mails.count.one' : 'bo.mails.count', {
    n: lines.length,
  })
  const rangeError = (e: 'format' | 'order' | null | undefined) =>
    e ? say(`bo.mails.range.${e}`) : undefined
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={await adminTabs(w, 'mails')} />
      <div className="bo-head">
        <FilterForm className="bo-filters bo-filters--dense bo92-filters">
          <div className="iv-field bo92-recipient">
            <label className="iv-field__label" htmlFor="bo92-dest">
              {say('bo.mails.filter.recipient')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo92-dest"
                type="search"
                name="destinataire"
                defaultValue={f.destinataire}
                placeholder={say('bo.mails.filter.recipient.hint')}
              />
            </div>
          </div>
          <Select
            className="bo92-state"
            name="etat"
            label={say('bo.mails.filter.state')}
            defaultValue={f.etat in STATES ? f.etat : ''}
            options={[
              { value: '', label: say('bo.mails.filter.state.all') },
              ...Object.entries(STATES).map(([value, s]) => ({
                value,
                label: say(`bo.mails.state.${s}`),
              })),
            ]}
            locale={locale}
          />
          <Select
            className="bo92-period"
            name="periode"
            label={say('bo.mails.filter.period')}
            defaultValue={f.periode}
            options={PERIODS.map((value) => ({ value, label: say(`bo.mails.period.${value}`) }))}
            locale={locale}
          />
          {f.periode === 'autre' && (
            <DateRangeField
              legend={say('bo.mails.range')}
              help={say('bo.mails.range.help')}
              from={{ name: 'du', defaultValue: f.du, error: rangeError(range?.errors.from) }}
              to={{ name: 'au', defaultValue: f.au, error: rangeError(range?.errors.to) }}
              locale={locale}
            />
          )}
        </FilterForm>
        <div className="bo-actions">
          <Badge tone="plain">{say('bo.mails.readonly')}</Badge>
        </div>
      </div>
      {held && (
        <StatusBanner tone="warning" wide title={say('bo.mails.held.title')} locale={locale}>
          {say('bo.mails.held.text')}
        </StatusBanner>
      )}
      {read === null && <p className="iv-note">{say('bo.mails.unavailable')}</p>}
      {read !== null && (
        <Region cls="iv-datatable-wrap" by="bo92-liste">
          <table className="iv-datatable iv-datatable--compact">
            <caption id="bo92-liste">
              {say('bo.mails.title')}
              <small>
                {say(none ? 'bo.mails.caption.held' : 'bo.mails.caption', { count, when })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 130 }}>
                  {say('bo.mails.col.when')}
                </th>
                <th scope="col">{say('bo.mails.col.template')}</th>
                <th scope="col" style={{ width: 300 }}>
                  {say('bo.mails.col.recipient')}
                </th>
                <th scope="col" style={{ width: 300 }}>
                  {say('bo.mails.col.state')}
                </th>
              </tr>
            </thead>
            <tbody>
              {page.length === 0 && (
                <tr>
                  <td colSpan={4}>{say('bo.mails.empty')}</td>
                </tr>
              )}
              {page.map((line) => (
                <tr key={line.id}>
                  <td>
                    {w.date(line.createdAt)}
                    <span className="bo-sub">{w.time(line.createdAt)}</span>
                  </td>
                  <td>
                    {(line.subjectKey && say(line.subjectKey)) || say('bo.mails.template.unknown')}
                  </td>
                  <td>
                    {line.recipient ? (
                      <>
                        {line.recipient.name}
                        <span className="bo-sub">
                          {recipientSub(line.recipient, say, line.run)}
                        </span>
                      </>
                    ) : (
                      line.recipientAddress
                    )}
                  </td>
                  <td>
                    <State line={line} w={w} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Region>
      )}
      {read?.more && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.mails.more', { n: all.length })}</span>
        </p>
      )}
      {pages > 1 && (
        <Pager
          label={say('bo.mails.pages')}
          current={current}
          total={pages}
          query={kept.toString()}
          locale={locale}
        />
      )}
      {page.some((l) => l.status === 'pending' && l.retry) && (
        <p className="iv-note">
          <Icon name="clock" />
          <span>{say('bo.mails.retry.note')}</span>
        </p>
      )}
      {page.some((l) => l.status === 'kept') && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.mails.kept.note')}</span>
        </p>
      )}
      {!held && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.mails.note')}</span>
        </p>
      )}
    </Page>
  )
}

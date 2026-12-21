import './audit.css'
import { ButtonLink, DateRangeField, EmptyState, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  type AuditLine,
  actionText,
  actorLines,
  auditPage,
  bounds,
  changeText,
  KINDS,
  PERIODS,
  periodDays,
  periodOf,
  reasonText,
  subjectLines,
} from '../../../../lib/audit'
import { one as singular } from '../../../../lib/mails'
import { short, type Words, words } from '../../../../lib/say'
import { FilterForm, Pager, RecordTabs } from '../../_parts/client'
import { one, Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { adminTabs, readsAudit } from '../tabs'
import { Exporter } from './export'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function Line({ line, w }: { line: AuditLine; w: Words }) {
  const { say, locale } = w
  const col = (key: string) => say(`bo.audit.col.${key}`)
  const actor = actorLines(line.actor, say)
  const subject = subjectLines(line.subject, say, line.actor)
  const changed = changeText(line, say, locale)
  const why = reasonText(line, say)
  return (
    <tr>
      <td data-label={col('when')}>
        {w.date(line.occurredAt)}
        <span className="bo-sub">{w.time(line.occurredAt)}</span>
      </td>
      <td data-label={col('who')}>
        {actor.name}
        <span className="bo-sub">{actor.sub}</span>
      </td>
      <td data-label={col('for')}>
        {line.onBehalfOf ? (
          line.onBehalfOf.name
        ) : (
          <span className="iv-muted">{say('bo.audit.nobody')}</span>
        )}
      </td>
      <td data-label={col('subject')}>
        {subject.type}
        {(subject.reference || subject.name) && (
          <span className="bo-sub">
            {subject.reference && <span className="iv-nowrap">{subject.reference}</span>}
            {subject.reference && subject.name && say('bo.audit.sep.list')}
            {subject.name}
          </span>
        )}
      </td>
      <td data-label={col('action')}>
        {actionText(line, say)}
        {!say(`bo.audit.action.${line.action}`) && (
          <span className="bo-sub">
            <code>{line.action}</code>
          </span>
        )}
      </td>
      <td data-label={col('changed')}>
        {changed || <span className="iv-muted">{say('bo.none.mark')}</span>}
      </td>
      <td data-label={col('why')}>
        {why.muted ? <span className="iv-muted">{why.text}</span> : why.text}
        {line.evidence && (
          <span className="bo-sub">{say('bo.audit.evidence', { title: line.evidence.title })}</span>
        )}
      </td>
    </tr>
  )
}

/**
 * BO-91 « Journal d'audit » (D3 `BO-91-journal`; back-office PRD, BO-91; #572 step 2): the
 * timeline searched, newest first, read only, for the administrator and compliance. Filters by
 * user, subject (a name or a reference), kind of action and period, read by `core`; « Autre
 * période » is BO-92's (D3 v116 `BO-92-emails-periode`). « Exporter » downloads the register's
 * workbook with its hashes (foundations 8.5), never filtered: only the whole chain proves that
 * no line is missing, and open whatever the table shows. Its states, the empty and unreadable
 * log, the note under the table and the cards at 390 px are D3 v170's (`BO-91-etats`,
 * `BO-91-journal-390`, #678).
 */
export default async function AuditLog({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!readsAudit(w)) notFound()
  const f = {
    utilisateur: one(query.utilisateur) ?? '',
    sujet: (one(query.sujet) ?? '').trim(),
    action: one(query.action) ?? '',
    periode: periodOf(one(query.periode)),
    du: one(query.du) ?? '',
    au: one(query.au) ?? '',
  }
  const asked = Math.min(1_000_000, Math.max(1, Math.floor(Number(one(query.page))) || 1))
  const typed = bounds(f.periode, f.du, f.au)
  const { range } = typed
  const week = periodDays()
  // Two dates that do not go together: the table keeps the period before, the default one (D3
  // v168 `BO-91-etats`, state 5), and the error stays under the date.
  const wrong = Boolean(range?.errors.from || range?.errors.to)
  const { since, until, days } = wrong ? { since: week.since, until: null, days: week } : typed
  const ask: Record<string, string> = { page: String(asked) }
  if (since) ask.since = since.toISOString()
  if (until) ask.until = until.toISOString()
  if (UUID.test(f.utilisateur)) ask.user = f.utilisateur
  if (f.sujet) ask.subject = f.sujet.slice(0, 100)
  if ((KINDS as readonly string[]).includes(f.action)) ask.kind = f.action
  let read = await auditPage(ask)
  // A page past the last (the filters narrowed): the last one.
  if (read && read.items.length === 0 && read.total > 0 && asked > 1) {
    read = await auditPage({
      ...ask,
      page: String(Math.max(1, Math.ceil(read.total / read.perPage))),
    })
  }
  const pages = read ? Math.max(1, Math.ceil(read.total / read.perPage)) : 1
  const kept = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    // A failed export's banner is the page's own, not the pages' it leads to.
    if (value && k !== 'page' && k !== 'erreur') kept.set(k, value)
  }
  const day = (d: string | null) => (d ? w.date(`${d}T12:00:00Z`) : '')
  const whole = (n: number) => new Intl.NumberFormat(locale).format(n)
  const count = read
    ? say(singular(read.total, locale) ? 'bo.audit.count.one' : 'bo.audit.count', {
        n: whole(read.total),
      })
    : ''
  // As BO-92 (D3 v116 `BO-92-emails-periode`): a typed period names its dates; one with a single
  // date says it; one whose dates do not go together is the default period (state 5).
  const when =
    f.periode !== 'autre' || wrong
      ? say('bo.audit.when.period')
      : range?.since && range.until
        ? say('bo.mails.when.range', { from: day(range.start), to: day(range.end) })
        : range?.since
          ? say('bo.mails.when.from', { from: day(range.start) })
          : range?.until
            ? say('bo.mails.when.to', { to: day(range.end) })
            : say('bo.mails.when.all')
  const rangeError = (e: 'format' | 'order' | null | undefined, side: 'from' | 'to') =>
    e === 'order' && side === 'to' && range?.start
      ? say('bo.audit.range.order', { date: day(range.start) })
      : e
        ? say(`bo.mails.range.${e}`)
        : undefined
  const filtered = Boolean(query.utilisateur || f.sujet || query.action)
  // « Retirer les filtres » keeps the period (D3 v168 `BO-91-etats`, state 1).
  const unfiltered = new URLSearchParams()
  for (const k of ['periode', 'du', 'au']) {
    const value = one(query[k])
    if (value) unfiltered.set(k, value)
  }
  const here = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    if (value && k !== 'erreur') here.set(k, value)
  }
  const page = (q: URLSearchParams) =>
    `/administration/journal-d-audit${q.size ? `?${q.toString()}` : ''}`
  const onPeriod = days
    ? say('bo.mails.when.range', { from: day(days.first), to: day(days.last) })
    : range?.since && range.until
      ? say('bo.mails.when.range', { from: day(range.start), to: day(range.end) })
      : range?.since
        ? say('bo.mails.when.from', { from: day(range.start) })
        : range?.until
          ? say('bo.mails.when.to', { to: day(range.end) })
          : ''
  const users = [...(read?.users ?? [])]
    .map((u) => ({
      value: u.id,
      label: u.disabled ? say('bo.audit.user.disabled', { name: short(u.name) }) : short(u.name),
      sort: short(u.name),
    }))
    .sort((a, b) => a.sort.localeCompare(b.sort, locale))
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={await adminTabs(w, 'audit')} />
      <Exporter
        href="/administration/journal-d-audit/export"
        failedBefore={one(query.erreur) === 'export'}
        texts={{
          readonly: say('bo.audit.readonly'),
          export: say('bo.audit.export'),
          busy: say('bo.audit.export.busy'),
          since: say('bo.audit.export.since', { time: '{{time}}' }),
          failedTitle: say('bo.audit.export.failed.title'),
          failed: say('bo.audit.export.failed'),
          retry: say('bo.audit.export.retry'),
          file: say('bo.audit.export.file'),
        }}
        locale={locale}
      />
      <FilterForm className="bo-filters bo-filters--dense bo91-filters">
        <Select
          className="bo91-user"
          name="utilisateur"
          label={say('bo.audit.filter.user')}
          defaultValue={read?.users.some((u) => u.id === f.utilisateur) ? f.utilisateur : ''}
          options={[
            { value: '', label: say('bo.audit.filter.user.all') },
            ...users.map(({ value, label }) => ({ value, label })),
          ]}
          locale={locale}
        />
        <div className="iv-field bo91-subject">
          <label className="iv-field__label" htmlFor="bo91-sujet">
            {say('bo.audit.filter.subject')}
          </label>
          <div className="iv-input iv-input--search">
            <Icon name="search" size="sm" />
            <input
              id="bo91-sujet"
              type="search"
              name="sujet"
              defaultValue={f.sujet}
              placeholder={say('bo.audit.filter.subject.hint')}
            />
          </div>
        </div>
        <Select
          className="bo91-kind"
          name="action"
          label={say('bo.audit.filter.kind')}
          defaultValue={(KINDS as readonly string[]).includes(f.action) ? f.action : ''}
          options={[
            { value: '', label: say('bo.audit.filter.kind.all') },
            ...KINDS.map((value) => ({ value, label: say(`bo.audit.kind.${value}`) })),
          ]}
          locale={locale}
        />
        <Select
          className="bo91-period"
          name="periode"
          label={say('bo.audit.filter.period')}
          defaultValue={f.periode}
          options={PERIODS.map((value) => ({
            value,
            label:
              value === '7-jours'
                ? say('bo.audit.period.7-jours', { from: day(week.first), to: day(week.last) })
                : say(`bo.audit.period.${value}`),
          }))}
          locale={locale}
        />
        {f.periode === 'autre' && (
          <DateRangeField
            legend={say('bo.mails.range')}
            help={say('bo.mails.range.help')}
            from={{ name: 'du', defaultValue: f.du, error: rangeError(range?.errors.from, 'from') }}
            to={{ name: 'au', defaultValue: f.au, error: rangeError(range?.errors.to, 'to') }}
            locale={locale}
          />
        )}
      </FilterForm>
      {read === null && (
        <div className="iv-box">
          <EmptyState
            icon="error"
            title={say('bo.audit.unreadable')}
            action={
              <ButtonLink as={Link} variant="secondary" href={page(here)}>
                {say('bo.audit.retry')}
              </ButtonLink>
            }
          >
            {say('bo.audit.unreadable.text')}
          </EmptyState>
        </div>
      )}
      {read !== null && read.total === 0 && (
        <div className="iv-box">
          {filtered ? (
            <EmptyState
              icon="search"
              title={say('bo.audit.empty.filtered')}
              action={
                <ButtonLink as={Link} variant="secondary" href={page(unfiltered)}>
                  {say('bo.audit.empty.clear')}
                </ButtonLink>
              }
            >
              {onPeriod
                ? say('bo.audit.empty.filtered.text', { when: onPeriod })
                : say('bo.audit.empty.filtered.text.all')}
            </EmptyState>
          ) : (
            <EmptyState icon="search" title={say('bo.audit.empty.period')} />
          )}
        </div>
      )}
      {read !== null && read.total > 0 && (
        <Region cls="iv-datatable-wrap" by="bo91-journal">
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo91-table">
            <caption id="bo91-journal">
              {say('bo.audit.title')}
              <small>{say('bo.audit.caption', { count, when })}</small>
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 98 }}>
                  {say('bo.audit.col.when')}
                </th>
                <th scope="col" style={{ width: 140 }}>
                  {say('bo.audit.col.who')}
                </th>
                <th scope="col" style={{ width: 132 }}>
                  {say('bo.audit.col.for')}
                </th>
                <th scope="col" style={{ width: 166 }}>
                  {say('bo.audit.col.subject')}
                </th>
                <th scope="col" style={{ width: 136 }}>
                  {say('bo.audit.col.action')}
                </th>
                <th scope="col">{say('bo.audit.col.changed')}</th>
                <th scope="col" style={{ width: 222 }}>
                  {say('bo.audit.col.why')}
                </th>
              </tr>
            </thead>
            <tbody>
              {read.items.map((line) => (
                <Line key={line.id} line={line} w={w} />
              ))}
            </tbody>
          </table>
        </Region>
      )}
      {pages > 1 && read && (
        <Pager
          label={say('bo.audit.pages')}
          current={Math.min(read.page, pages)}
          total={pages}
          query={kept.toString()}
          locale={locale}
        />
      )}
      {read !== null && read.total > 0 && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.audit.note')}</span>
        </p>
      )}
    </Page>
  )
}

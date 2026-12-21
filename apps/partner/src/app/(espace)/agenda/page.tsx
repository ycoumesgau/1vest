import './agenda.css'
import { type MessageKey, t } from '@1vest/i18n'
import { AgendaSent, AgendaWindow } from '@1vest/portal/agenda'
import { agendaPlace } from '@1vest/portal/agenda/server'
import {
  ButtonLink,
  DataTable,
  EmptyState,
  EventGroup,
  EventList,
  EventRow,
  Note,
  Select,
} from '@1vest/ui'
import { cookies } from 'next/headers'
import NextLink from 'next/link'
import {
  AgendaFilters,
  AgendaGrouping,
  AgendaMonth,
  AgendaView,
  FundsForAmount,
} from '../../../components/agenda'
import { ScopeSwitch } from '../../../components/scope'
import {
  type AgendaItem,
  actionOf,
  agendaItems,
  emptyMonths,
  FILTER_KINDS,
  fundsFor,
  groupsOf,
  ofName,
  PERIODS,
  periodOf,
  rangeOf,
  rowOf,
  todayOf,
  totalItems,
  totalsLine,
  totalsOf,
} from '../../../lib/agenda'
import {
  linkAgenda,
  linkAgendaState,
  openAgenda,
  previewAgenda,
  renewAgenda,
} from '../../../lib/agenda-actions'
import {
  AGENDA_VIEW_COOKIE,
  daysOf,
  horizonOf,
  monthEntries,
  monthOf,
  summaryOf,
} from '../../../lib/agenda-month'
import { partner } from '../../../lib/core'
import { SCOPE_PARAM, scopeOf } from '../../../lib/dashboard'
import { counted, day, holderName, money, say } from '../../../lib/format'
import { session } from '../../../lib/session'

const one = (v: string | undefined) => v ?? ''

/**
 * PAR-27 « Agenda » (D2 v153 `PAR-27`, `PAR-27-mois`, `PAR-27-etats`; v157 `PAR-27-etats` 11):
 * what 1vest dated for the firm's clients (`core`'s `GET calendar`), in a list by week or by
 * month with what they receive and pay, a date to confirm left out of the totals, or month by
 * month in a calendar. « Mes clients » or « Tout le cabinet », a client, a fund, a kind, a
 * period (the list's), a referent adviser; from a distribution to come, the funds open for its
 * amount, by rule. The filters and the view are in the address, the server draws them; the
 * view is kept for the session.
 */
/** « Ajouter à mon agenda »'s calls, as server actions (`lib/agenda-actions`). */
const AGENDA = {
  open: openAgenda,
  preview: previewAgenda,
  renew: renewAgenda,
  link: linkAgenda,
  linkState: linkAgendaState,
}

export default async function Agenda({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { me, locale, firmAdmin } = await session()
  const place = await agendaPlace('partner')
  const today = todayOf()
  const period = periodOf(query.periode)
  const range = rangeOf(period, today)
  const by = query.par === 'mois' ? 'month' : 'week'
  // The referent adviser drives the scope once chosen: « Tous », the firm; oneself, « Mes
  // clients »; another adviser, his clients. Otherwise the scope switch (PAR-10's).
  const chosen = query.conseiller
  const scope =
    chosen === undefined
      ? scopeOf(query[SCOPE_PARAM], firmAdmin)
      : chosen === me.user.id
        ? 'mine'
        : 'firm'
  const adviserId = chosen && chosen !== me.user.id ? chosen : ''
  const holderId = one(query.client)
  const fundId = one(query.fonds)
  const kind = (FILTER_KINDS as readonly string[]).includes(one(query.type)) ? one(query.type) : ''
  const base = { scope: scope === 'mine' ? ('mine' as const) : ('all' as const), adviserId }
  // « Liste » or « Mois »: the address says it, or the view left in this session; the month
  // view opens on the current month and reads up to its end text's horizon.
  const kept = (await cookies()).get(AGENDA_VIEW_COOKIE)?.value
  const view = query.vue === 'mois' || (query.vue !== 'liste' && kept === 'mois') ? 'month' : 'list'
  const month = monthOf(query.mois, today)
  const days = daysOf(month)
  const horizon = horizonOf(month, period, today)
  const window = view === 'month' ? { from: days.from, to: horizon } : range

  const [all, filtered, catalogue, book] = await Promise.all([
    agendaItems({ ...base, from: window.from, to: window.to }),
    agendaItems({ ...base, holderId, fundId, kind, from: window.from, to: window.to }),
    partner.catalogue(),
    // The book only feeds the filters' options: its failure leaves the dates' names.
    partner.holders({ scope: 'firm' }).catch(() => null),
  ])
  // A refusal of `core` on the scope itself (an adviser the caller may not read) is not an empty
  // agenda. A client outside the scope the form now asks (a colleague's client, then « Mes
  // clients »; one's own client, then another referent adviser) is: no date for these filters
  // (PAR-27-etats 6), the filters still drawn.
  if (all === null) {
    return (
      <EmptyState icon="warning" title={t('partner.not_found.title', locale)} headingLevel="h2" />
    )
  }
  const fetched = filtered ?? []
  // The month view: the month's dates; the first one after it, for « Échéance suivante ».
  const lines = view === 'month' ? fetched.filter((i) => i.date <= days.to) : fetched
  const after = fetched
    .filter((i) => i.date > days.to && i.status !== 'cancelled')
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  const firm = scope === 'firm'
  const past = view === 'list' && period === 'passees'
  const items: AgendaItem[] = [...lines].sort((a, b) =>
    past ? b.date.localeCompare(a.date) || a.key.localeCompare(b.key) : 0,
  )
  const set = Boolean(holderId || fundId || kind)

  // The scope's clients and the firm's advisers, whatever the dates of the window (D2 v153
  // `PAR-27-mois`), then any the dates name; the funds the clients hold, then any a date names.
  const referent = adviserId || (scope === 'mine' ? me.user.id : '')
  const named = new Map<string, string>()
  for (const c of book?.items ?? [])
    if (!referent || c.referent?.id === referent) named.set(c.id, c.name)
  for (const i of all) named.set(i.holder.id, i.holder.name)
  const clients = [...named.entries()]
  const advisers = new Map<string, string>([[me.user.id, me.user.displayName]])
  for (const c of book?.items ?? []) if (c.referent) advisers.set(c.referent.id, c.referent.name)
  for (const i of all) if (i.adviser) advisers.set(i.adviser.id, i.adviser.name)
  const funds = new Map<string, string>()
  for (const f of catalogue) if (f.heldByClients) funds.set(f.id, f.name)
  for (const i of all) if (i.fund) funds.set(i.fund.id, i.fund.name)
  // A chosen client, fund or adviser with no date in the window shown (another month, another
  // period) stays chosen on screen, as it stays in the address and still filters.
  const [holder, firmView] = await Promise.all([
    holderId && !clients.some(([id]) => id === holderId) ? partner.holder(holderId) : null,
    adviserId && !advisers.has(adviserId) ? partner.firm() : null,
  ])
  if (holder) clients.push([holder.id, holderName(holder)])
  const member = firmView?.team.find((m) => m.userId === adviserId)
  if (member) advisers.set(member.userId, member.name)
  const held = fundId && !funds.has(fundId) ? catalogue.find((f) => f.id === fundId) : undefined
  if (held) funds.set(held.id, held.name)

  const totals = totalsOf(items)
  // The month's line: a month over says what was received; the current month, what is still to
  // come from today, as the list's « à venir » does; a month ahead, all of it.
  const monthTotals = totalsOf(
    days.from <= today && today <= days.to ? items.filter((i) => i.date >= today) : items,
  )
  const groups = groupsOf(items, by, locale)
  const rest = past ? null : emptyMonths(items, range, locale)
  const example = items.some((i) => i.example)

  const action = (i: AgendaItem) => {
    const kind = actionOf(i)
    if (!kind) return undefined
    if (kind === 'restricted')
      return (
        <span className="iv-t-footnote iv-muted">{t('partner.agenda.restricted', locale)}</span>
      )
    const amount = i.amount ?? 0
    const { listed, over } = fundsFor(amount, catalogue, locale)
    // A company or a client without civility: the masculine, as French says « ce client ».
    const female = i.holder.gender === 'female'
    return (
      <FundsForAmount
        holderId={i.holder.id}
        funds={listed}
        over={over}
        locale={locale}
        texts={{
          button: t('partner.agenda.funds.button', locale),
          title: say('partner.agenda.funds.title', locale, { amount: money(amount, locale) }),
          event: say(
            i.example ? 'partner.agenda.funds.event.demo' : 'partner.agenda.funds.event',
            locale,
            {
              ofFund: ofName(i.fund?.name ?? '', locale),
              client: i.holder.name,
              date: day(i.date, locale),
            },
          ),
          rule: t(female ? 'partner.agenda.funds.rule.f' : 'partner.agenda.funds.rule.m', locale),
          none: t(female ? 'partner.agenda.funds.none.f' : 'partner.agenda.funds.none.m', locale),
          all: t('partner.agenda.funds.all', locale),
          close: t('partner.agenda.funds.close', locale),
          subscribe: t('partner.agenda.funds.subscribe', locale),
        }}
      />
    )
  }

  // « sur les 30 prochains jours », « avant aujourd’hui »: one key per period, never a lowercased label.
  const when = t(`partner.agenda.none.when.${period}` as MessageKey, locale)
  const empty =
    view === 'list' && items.length === 0 && set ? (
      kind === 'capital_call' && !holderId && !fundId ? (
        <EmptyState icon="calendar" title={t('partner.agenda.none.calls', locale)} box>
          {t('partner.agenda.none.calls.text', locale)}
        </EmptyState>
      ) : (
        <EmptyState
          icon="calendar"
          title={t('partner.agenda.none.filters', locale)}
          box
          action={
            <ButtonLink as={NextLink} variant="secondary" href="/agenda">
              {t('partner.agenda.none.clear', locale)}
            </ButtonLink>
          }
        >
          {fundId && !holderId && !kind
            ? say('partner.agenda.none.filters.fund', locale, {
                fund: funds.get(fundId) ?? '',
                when,
              })
            : say('partner.agenda.none.filters.text', locale, { when })}
        </EmptyState>
      )
    ) : null

  // « Par mois »: the totals of each month of the period first (D2 `PAR-27-etats` 2).
  const months = by === 'month' && !past ? monthRows(items, range, locale) : null

  return (
    <div className="iv-vstack par-page par-agenda">
      <div className="par-head">
        <div className="iv-vstack par-head__text">
          <p className="iv-t-body iv-muted">
            {view === 'month'
              ? t('partner.agenda.intro.month', locale)
              : past
                ? say('partner.agenda.intro.past', locale, { to: day(range.to, locale) })
                : say('partner.agenda.intro', locale, {
                    from: day(range.from ?? today, locale),
                    to: day(range.to, locale),
                  })}
          </p>
        </div>
        {/* Beside the title, as D2 draws it (v153 `PAR-27-mois`, v157 `PAR-27`): the scope, then
            « Ajouter à mon agenda ». */}
        <div className="par-agenda__tools">
          <ScopeSwitch
            clear={['conseiller']}
            value={scope}
            label={t('partner.dashboard.scope', locale)}
            mine={t('partner.dashboard.scope.mine', locale)}
            firm={t('partner.dashboard.scope.firm', locale)}
          />
          <AgendaWindow
            audience="partner"
            base={place.base}
            device={place.device}
            actions={AGENDA}
            locale={locale}
          />
        </div>
      </div>
      <AgendaSent audience="partner" locale={locale} />

      <div className="par-agenda__row">
        <AgendaFilters className="par-agenda__filters">
          {query[SCOPE_PARAM] && (
            <input type="hidden" name={SCOPE_PARAM} value={query[SCOPE_PARAM]} />
          )}
          {by === 'month' && <input type="hidden" name="par" value="mois" />}
          {/* The view shown goes with every filter: the address wins over the session's. */}
          <input type="hidden" name="vue" value={view === 'month' ? 'mois' : 'liste'} />
          {view === 'month' && <input type="hidden" name="mois" value={month} />}
          {/* « Période » is the list's: the month view keeps it for the way back. */}
          {view === 'month' && query.periode && (
            <input type="hidden" name="periode" value={period} />
          )}
          <Select
            name="client"
            label={t('partner.agenda.filter.client', locale)}
            defaultValue={holderId}
            options={[
              { value: '', label: t('partner.agenda.filter.all', locale) },
              ...clients.map(([id, name]) => ({ value: id, label: name })),
            ]}
            locale={locale}
          />
          <Select
            name="fonds"
            label={t('partner.agenda.filter.fund', locale)}
            defaultValue={fundId}
            options={[
              { value: '', label: t('partner.agenda.filter.all', locale) },
              ...[...funds.entries()].map(([id, name]) => ({ value: id, label: name })),
            ]}
            locale={locale}
          />
          <Select
            name="type"
            label={t('partner.agenda.filter.kind', locale)}
            defaultValue={kind}
            options={[
              { value: '', label: t('partner.agenda.filter.all', locale) },
              ...FILTER_KINDS.map((k) => ({
                value: k,
                label: t(`partner.agenda.filter.kind.${k}` as MessageKey, locale),
              })),
            ]}
            locale={locale}
          />
          {view === 'list' && (
            <Select
              className="par-agenda__period"
              name="periode"
              label={t('partner.agenda.filter.period', locale)}
              defaultValue={period}
              options={PERIODS.map((p) => ({
                value: p,
                label: t(`partner.agenda.period.${p}` as MessageKey, locale),
              }))}
              locale={locale}
            />
          )}
          <Select
            name="conseiller"
            label={t('partner.agenda.filter.adviser', locale)}
            defaultValue={scope === 'mine' ? me.user.id : adviserId}
            options={[
              { value: '', label: t('partner.agenda.filter.all', locale) },
              ...[...advisers.entries()].map(([id, name]) => ({ value: id, label: name })),
            ]}
            locale={locale}
          />
        </AgendaFilters>
        <AgendaView
          value={view}
          texts={{
            label: t('partner.agenda.view', locale),
            list: t('partner.agenda.view.list', locale),
            month: t('partner.agenda.view.month', locale),
          }}
        />
      </div>

      {view === 'month' ? (
        <AgendaMonth
          month={month}
          today={today}
          events={items.map((i) => ({ ...rowOf(i, firm, locale), action: action(i) }))}
          entries={monthEntries(items, locale)}
          summary={summaryOf(month, totalsLine(monthTotals, locale, days.to < today), locale)}
          next={after?.date}
          end={say('partner.agenda.month.end', locale, { date: day(horizon, locale) })}
          locale={locale}
        />
      ) : (
        (empty ?? (
          <section className="iv-vstack par-agenda__dates" aria-labelledby="h-agenda">
            <div className="par-agenda__totals">
              <div className="iv-vstack par-agenda__totals-text">
                <h2 className="iv-t-title-3" id="h-agenda">
                  {t(past ? 'partner.agenda.totals.past' : 'partner.agenda.totals', locale)}
                </h2>
                <p className="iv-t-footnote iv-muted">
                  {say('partner.agenda.totals.period', locale, {
                    line: totalsLine(totals, locale, past),
                  })}
                </p>
              </div>
              <AgendaGrouping
                value={by}
                texts={{
                  label: t('partner.agenda.by', locale),
                  week: t('partner.agenda.by.week', locale),
                  month: t('partner.agenda.by.month', locale),
                }}
              />
            </div>
            {months && (
              <DataTable
                id="agenda-months"
                caption={t('partner.agenda.month.title', locale)}
                hideCaption
                density="compact"
                rows={months.rows}
                rowKey={(r) => r.month}
                columns={[
                  {
                    key: 'month',
                    header: t('partner.agenda.month.col.month', locale),
                    cell: (r) => r.label,
                  },
                  {
                    key: 'receive',
                    header: t('partner.agenda.month.col.receive', locale),
                    numeric: true,
                    cell: (r) => r.receive,
                  },
                  {
                    key: 'pay',
                    header: t('partner.agenda.month.col.pay', locale),
                    numeric: true,
                    cell: (r) => r.pay,
                  },
                ]}
                total={{
                  label: t('partner.agenda.month.total', locale),
                  values: {
                    receive: money(totals.receive, locale),
                    pay: money(totals.pay, locale),
                  },
                }}
              />
            )}
            {months && totals.tbc > 0 && (
              <p className="iv-t-footnote iv-muted">
                {counted('partner.agenda.month.tbc', totals.tbc, locale)}
              </p>
            )}
            <EventList
              label={t(
                by === 'week' ? 'partner.agenda.list.week' : 'partner.agenda.list.month',
                locale,
              )}
            >
              {groups.flatMap((g) => [
                <EventGroup
                  key={`g:${g.key}`}
                  title={g.title}
                  totals={totalItems(g.totals, locale, past)}
                />,
                ...g.items.map((i) => (
                  <EventRow
                    key={i.key}
                    {...rowOf(i, firm, locale)}
                    action={action(i)}
                    linkAs={NextLink}
                    locale={locale}
                  />
                )),
              ])}
              {/* « Passées » with nothing and no filter: the frame's own line (D2 `PAR-27`). */}
              {groups.length === 0 && !rest && (
                <li key="none" className="par-agenda__none">
                  {t('partner.agenda.none.months', locale)}
                </li>
              )}
              {rest && <EventGroup key="rest" title={rest} />}
              {rest && (
                <li key="rest-none" className="par-agenda__none">
                  {t('partner.agenda.none.months', locale)}
                </li>
              )}
            </EventList>
          </section>
        ))
      )}

      <Note>{t('partner.agenda.note', locale)}</Note>
      {example && <p className="iv-t-footnote iv-muted">{t('partner.agenda.demo', locale)}</p>}
    </div>
  )
}

/** « Nov. 2026 », « Déc. 2026 » (D2 `PAR-27-etats` 2). */
function shortMonth(month: string, locale: 'fr' | 'en') {
  const name = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`))
  return `${name.charAt(0).toLocaleUpperCase('fr')}${name.slice(1)} ${month.slice(0, 4)}`
}

/** Each month of the period with what the clients receive and pay (D2 `PAR-27-etats` 2). */
function monthRows(
  items: AgendaItem[],
  range: { from: string | null; to: string },
  locale: 'fr' | 'en',
) {
  const rows: { month: string; label: string; receive: string; pay: string }[] = []
  const start = (range.from ?? range.to).slice(0, 7)
  for (let m = start; m <= range.to.slice(0, 7); ) {
    const of = totalsOf(items.filter((i) => i.date.startsWith(m)))
    rows.push({
      month: m,
      label: shortMonth(m, locale),
      receive: money(of.receive, locale),
      pay: money(of.pay, locale),
    })
    const [y, mo] = m.split('-').map(Number) as [number, number]
    m = `${mo === 12 ? y + 1 : y}-${String((mo % 12) + 1).padStart(2, '0')}`
  }
  return { rows }
}

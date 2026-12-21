import type { Locale, MessageKey } from '@1vest/i18n'
import { t } from '@1vest/i18n'
import { PinnedViewsSection } from '@1vest/portal/assistant/pinned'
import {
  Age,
  Avatar,
  Badge,
  BarChart,
  DataTable,
  EmptyState,
  type IconName,
  InfoTip,
  List,
  ListItem,
  NextEvents,
  Note,
  StatusBanner,
  SummaryCard,
} from '@1vest/ui'
import NextLink from 'next/link'
import { Suspense } from 'react'
import { ScopeSwitch } from '../../../components/scope'
import { agendaItems, nextOf, plusDays, rowOf, todayOf, weekItems } from '../../../lib/agenda'
import { listedReport, reportHref } from '../../../lib/company-reports'
import {
  type Activity,
  type CompanyReportLine,
  type DashboardLine,
  partner,
} from '../../../lib/core'
import { hrefOf, PIPELINE_ORDER, SCOPE_PARAM, scopeOf, scopeWord } from '../../../lib/dashboard'
import {
  clock,
  counted,
  day,
  daysSince,
  feminine,
  money,
  say,
  sayMaybe,
  shortOf,
  when,
} from '../../../lib/format'
import { session } from '../../../lib/session'
import { DUE_PARAM, dueWord } from '../../../lib/updates'
import './dashboard.css'

const LINE_ICON: Record<DashboardLine['kind'], IconName> = {
  subscription_to_act: 'signature',
  request_from_onevest: 'attach',
  spot_check_request: 'attach',
  client_to_remind: 'mail',
  introduction_proposed: 'person',
}

function waitingLine(line: DashboardLine, locale: Locale) {
  const name = line.holderName ?? ''
  const amount = line.amount !== null ? money(line.amount, locale, 0, line.currency ?? 'EUR') : null
  const fund = line.fund?.name ?? null
  let title: string
  let meta: (string | null)[]
  if (line.kind === 'introduction_proposed') {
    // « Être mis en relation » (D2 PAR-20 · Mise en relation, états, state 1).
    title = say('partner.dashboard.introduction', locale, { name: line.clientName ?? '' })
    meta = [t('partner.dashboard.introduction.meta', locale)]
  } else if (line.kind === 'spot_check_request') {
    // A sampling check's request (D2 v194 10, v196 10 bis).
    title = say('partner.dashboard.request', locale, { name: line.name ?? '' })
    meta = [
      say('partner.spot.dashboard.meta', locale, {
        year: line.year ?? '',
        date: line.dueOn ? day(line.dueOn, locale) : '',
      }),
    ]
  } else if (line.kind === 'request_from_onevest') {
    title = say('partner.dashboard.request', locale, { name })
    meta = [line.subject ?? null, line.fund ? shortOf(line.fund) : null, amount]
  } else if (line.kind === 'client_to_remind') {
    title = say('partner.dashboard.remind', locale, { name })
    meta = [
      say('partner.dashboard.remind.meta', locale, { date: day(line.since, locale) }),
      fund,
      amount,
    ]
  } else {
    const validate = line.status === 'awaiting_adviser'
    title = say(validate ? 'partner.dashboard.to_validate' : 'partner.dashboard.to_act', locale, {
      name,
    })
    meta = [
      fund,
      amount,
      validate
        ? t('partner.dashboard.to_validate.meta', locale)
        : sayMaybe(`status.partner.${line.status}`, locale),
    ]
  }
  const days = daysSince(line.since)
  return (
    <ListItem
      key={`${line.kind}-${line.introductionId ?? line.requestId ?? line.subscriptionId}`}
      href={hrefOf(line)}
      linkAs={NextLink}
      icon={LINE_ICON[line.kind]}
      title={title}
      meta={meta.filter(Boolean).join(' · ')}
      trail={
        <Age level={line.late ? 'red' : days >= 2 ? 'amber' : 'ok'} locale={locale}>
          {line.late && line.dueOn
            ? say('partner.spot.age.late', locale, { days: daysSince(line.dueOn) })
            : days === 0
              ? t('partner.age.today', locale)
              : say('partner.age.days', locale, { days })}
        </Age>
      }
    />
  )
}

/**
 * « Erreur signalée : … » (D2 v219 5): the panel « Aider … » on the page of the company's line. Its
 * age stays neutral: no deadline is set for the adviser.
 */
function reportItem(r: CompanyReportLine, locale: Locale) {
  const days = daysSince(r.at)
  const line = listedReport(r, locale).home
  return (
    <ListItem
      key={`report-${r.holderId}`}
      href={reportHref(r.page ?? '/clients/mises-a-jour', r.holderId)}
      linkAs={NextLink}
      icon="warning"
      title={line.title}
      meta={line.meta}
      trail={
        <>
          {/* « Responsable : » whoever prepared the file, else the referent (v219 5); at 390 px it
              goes into the opened line (7 c). */}
          {r.assignee.name ? (
            <span className="iv-assignee par-dash__owner">
              <Avatar name={r.assignee.name} decorative />
              {t('partner.dashboard.responsible', locale)}
              {r.assignee.name}
            </span>
          ) : null}
          <Age level="ok" locale={locale}>
            {days === 0
              ? t('partner.age.today', locale)
              : say('partner.age.days', locale, { days })}
          </Age>
        </>
      }
    />
  )
}

const ACTIVITY_ICON: Record<string, IconName> = {
  'subscription.units_issued': 'check-circle',
  'subscription.funded': 'bank',
  'subscription.approved': 'check-circle',
  'subscription.signed': 'signature',
  'subscription.sign': 'signature',
  'subscription.info_requested': 'attach',
  'subscription.request_info': 'attach',
  'file.approved': 'shield-check',
  'file.first_approval': 'shield-check',
  'document.added': 'document',
  'document.published': 'document',
}

/**
 * Her consent to show the firm what she subscribed alone, or its withdrawal (D2 v133): « Albane
 * Ravier vous montre ses souscriptions faites seule », the marker on the consent; it opens her
 * « Souscriptions ».
 */
function consentLine(line: Activity, female: boolean, locale: Locale) {
  const shown = line.action === 'holder.direct_orders_shown'
  const key = `partner.direct.activity.${shown ? 'shown' : 'hidden'}${female ? '' : '.m'}`
  return (
    <ListItem
      key={line.id}
      href={line.holderId ? `/clients/${line.holderId}/souscriptions` : undefined}
      linkAs={line.holderId ? NextLink : undefined}
      icon="person"
      title={say(key as MessageKey, locale, { name: line.holderName ?? '' })}
      meta={when(line.occurredAt, locale)}
      trail={shown ? <Badge tone="plain">{t('partner.direct.badge', locale)}</Badge> : undefined}
    />
  )
}

const CONSENT = ['holder.direct_orders_shown', 'holder.direct_orders_hidden']

function activityLine(line: Activity, funds: Map<string, string>, locale: Locale) {
  const event =
    line.kind === 'fund_document' ? line.title : sayMaybe(`partner.event.${line.action}`, locale)
  if (!event) return null
  const title = line.holderName
    ? say('partner.event.line', locale, { event, name: line.holderName })
    : event
  const fund = line.fundId ? funds.get(line.fundId) : undefined
  const by = line.action.startsWith('file.') ? t('partner.event.by_compliance', locale) : fund
  const href =
    line.subjectType === 'subscription'
      ? `/souscriptions/${line.subjectId}`
      : line.holderId
        ? `/clients/${line.holderId}`
        : undefined
  return (
    <ListItem
      key={line.id}
      href={href}
      linkAs={href ? NextLink : undefined}
      icon={ACTIVITY_ICON[line.action] ?? 'info'}
      title={title}
      meta={[by, when(line.occurredAt, locale)].filter(Boolean).join(' · ')}
      trail={href ? undefined : null}
    />
  )
}

/**
 * PAR-10 (D2 v115): what waits on the adviser, the pipeline, files due, assets, activity, and the
 * views pinned from the assistant (D2 v159).
 */
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { locale, firmAdmin } = await session()
  const scope = scopeOf((await searchParams)[SCOPE_PARAM], firmAdmin)
  const today = todayOf()
  const [data, catalogue, dated, brand, reports] = await Promise.all([
    partner.dashboard(scope),
    partner.funds(),
    // « Prochaines échéances » (D2 `Main`): the next 30 days of the same scope (lot 7, #439).
    agendaItems({ scope: scope === 'firm' ? 'all' : 'mine', from: today, to: plusDays(today, 30) }),
    // « PAR-61 · États » 5: the head's space prepared from the firm's site, until it is saved.
    firmAdmin
      ? partner.firm().then(
          (f) => f?.brand ?? null,
          () => null,
        )
      : null,
    // A report on a company's file of the scope (D2 v219 5): first in « Ce qui attend … ».
    partner.companyReports(scope).catch(() => []),
  ])
  if (!data) {
    return (
      <EmptyState icon="warning" title={t('partner.not_found.title', locale)} headingLevel="h2" />
    )
  }
  const funds = new Map<string, string>([
    ...catalogue.map((f) => [f.id, f.name] as [string, string]),
    ...data.assets.byFund.map((f) => [f.id, f.name] as [string, string]),
  ])
  const firm = scope === 'firm'
  // Her civility genders the consent's line: read once per client it names.
  const consenting = [
    ...new Set(
      data.activity
        .filter((line) => CONSENT.includes(line.action) && line.holderId)
        .map((line) => line.holderId as string),
    ),
  ]
  const holders = new Map(
    await Promise.all(consenting.map(async (id) => [id, await partner.holder(id)] as const)),
  )
  const femaleOf = (id: string | null) => {
    const holder = id ? holders.get(id) : null
    return holder ? feminine(holder) : false
  }
  const activity = data.activity
    .map((line) =>
      CONSENT.includes(line.action)
        ? consentLine(line, femaleOf(line.holderId), locale)
        : activityLine(line, funds, locale),
    )
    .filter((line) => line !== null)
  const pipeline = PIPELINE_ORDER.flatMap((status) =>
    data.pipeline.filter((p) => p.status === status),
  )
  const since = { date: day(data.since, locale), time: clock(data.since, locale) }
  const waiting = [
    ...reports.map((r) => reportItem(r, locale)),
    ...data.waiting.map((line) => waitingLine(line, locale)),
  ]
  const lead = [
    waiting.length === 0
      ? t('partner.dashboard.lead.none', locale)
      : counted('partner.dashboard.lead', waiting.length, locale),
    counted('partner.dashboard.lead.since', activity.length, locale, since),
  ].join(' ')
  const updates = [
    {
      key: 'overdue',
      word: dueWord.overdue,
      title: t('partner.dashboard.updates.overdue', locale),
      meta: t('partner.dashboard.updates.overdue.meta', locale),
      count: data.updatesDue.overdue,
      tone: 'error' as const,
    },
    {
      key: 'within30',
      word: dueWord.within30Days,
      title: t('partner.dashboard.updates.within30', locale),
      count: data.updatesDue.within30Days,
      tone: 'warning' as const,
    },
    {
      key: 'within90',
      word: dueWord.within90Days,
      title: t('partner.dashboard.updates.within90', locale),
      count: data.updatesDue.within90Days,
      tone: 'plain' as const,
    },
  ]
  const { assets } = data
  const next = nextOf(dated ?? [], today)

  return (
    <div className="iv-vstack par-page">
      <div className="par-head">
        <p className="iv-t-body iv-muted">{lead}</p>
        <ScopeSwitch
          value={scope}
          label={t('partner.dashboard.scope', locale)}
          mine={t('partner.dashboard.scope.mine', locale)}
          firm={t('partner.dashboard.scope.firm', locale)}
        />
      </div>
      {brand?.prepared && (
        <StatusBanner wide>
          {t('partner.brand.prepared', locale)}{' '}
          <NextLink className="iv-link" href="/cabinet/personnalisation">
            {t('partner.brand.prepared.link', locale)}
          </NextLink>
        </StatusBanner>
      )}

      <section className="iv-box" aria-labelledby="attend">
        <div className="iv-box__head">
          <h2 id="attend" className="iv-box__title">
            {t(firm ? 'partner.dashboard.waiting.firm' : 'partner.dashboard.waiting', locale)}
          </h2>
          {waiting.length > 0 && <Badge tone="info">{waiting.length}</Badge>}
        </div>
        {waiting.length === 0 ? (
          <EmptyState
            icon="check-circle"
            title={t('partner.dashboard.waiting.empty', locale)}
            headingLevel="h3"
          >
            {t('partner.dashboard.waiting.empty.body', locale)}
          </EmptyState>
        ) : (
          <List>{waiting}</List>
        )}
      </section>

      <div className="par-grid2">
        <section className="iv-box" aria-labelledby="pipeline">
          <div className="iv-box__head">
            <h2 id="pipeline" className="iv-box__title">
              {t('partner.dashboard.pipeline', locale)}
            </h2>
            <NextLink className="iv-link iv-t-footnote" href="/souscriptions">
              {t('partner.see_all', locale)}
            </NextLink>
          </div>
          {pipeline.length === 0 ? (
            <p className="iv-t-body iv-muted">{t('partner.dashboard.pipeline.empty', locale)}</p>
          ) : (
            <DataTable
              id="pipeline-table"
              caption={t('partner.dashboard.pipeline.caption', locale)}
              hideCaption
              density="compact"
              rowLink
              rows={pipeline}
              rowKey={(row) => row.status}
              columns={[
                {
                  key: 'status',
                  header: t('partner.dashboard.pipeline.status', locale),
                  cell: (row) => (
                    <NextLink
                      className="iv-link iv-rowlink"
                      href={`/souscriptions?statut=${row.status}&${SCOPE_PARAM}=${scopeWord[scope]}`}
                    >
                      {row.status === 'units_issued'
                        ? t('partner.dashboard.pipeline.issued', locale)
                        : sayMaybe(`status.partner.${row.status}`, locale)}
                    </NextLink>
                  ),
                },
                {
                  key: 'count',
                  header: t('partner.dashboard.pipeline.count', locale),
                  numeric: true,
                  cell: (row) => row.count,
                },
                {
                  key: 'amount',
                  header: t('partner.dashboard.pipeline.amount', locale),
                  numeric: true,
                  cell: (row) => money(row.amount, locale, 0, row.currency),
                },
              ]}
              locale={locale}
            />
          )}
          <Note>{t('partner.amount.excl_fees', locale)}</Note>
        </section>

        <div className="iv-vstack par-dash__side">
          <section className="iv-box" aria-labelledby="updates">
            <div className="iv-box__head">
              <h2 id="updates" className="iv-box__title">
                {t('partner.dashboard.updates', locale)}
              </h2>
              {/* « Tout voir » (D2 v159 `Main`): PAR-26, in the same scope. */}
              <NextLink
                className="iv-link iv-t-footnote"
                href={`/clients/mises-a-jour?${SCOPE_PARAM}=${scopeWord[scope]}`}
              >
                {t('partner.updates.all', locale)}
              </NextLink>
            </div>
            <List>
              {updates.map((u) => (
                <ListItem
                  key={u.key}
                  title={u.title}
                  meta={u.meta}
                  href={`/clients/mises-a-jour?${SCOPE_PARAM}=${scopeWord[scope]}&${DUE_PARAM}=${u.word}`}
                  linkAs={NextLink}
                  trail={
                    <Badge tone={u.count === 0 ? 'plain' : u.tone}>
                      {counted('partner.clients', u.count, locale)}
                    </Badge>
                  }
                />
              ))}
            </List>
          </section>
          {dated && (
            <NextEvents
              level={2}
              events={next.rows.map((i) => rowOf(i, firm, locale))}
              calendarHref={`/agenda?${SCOPE_PARAM}=${scopeWord[scope]}`}
              calendarLabel={t('partner.agenda.next.calendar', locale)}
              linkAs={NextLink}
              totals={next.rows.length > 0 ? weekItems(next.week, locale) : undefined}
              empty={t('partner.agenda.next.none', locale)}
              locale={locale}
            />
          )}
        </div>
      </div>

      <section className="iv-box" aria-labelledby="assets">
        <div className="iv-box__head">
          <h2 id="assets" className="iv-box__title">
            {t('partner.dashboard.assets', locale)}
          </h2>
          <Badge tone="plain">{t('partner.example_values', locale)}</Badge>
        </div>
        {assets.byFund.length === 0 ? (
          <p className="iv-t-body iv-muted">{t('partner.dashboard.assets.empty', locale)}</p>
        ) : (
          <div className="par-assets">
            <SummaryCard
              id="encours"
              wide
              label={
                // The (i) follows the card's title (D0 v158, D2 v210 PAR-10).
                <span className="par-titled">
                  {t(
                    firm ? 'partner.dashboard.assets.label.firm' : 'partner.dashboard.assets.label',
                    locale,
                  )}
                  <InfoTip
                    label={t('partner.clients.info.label', locale)}
                    text={t('partner.clients.info.text', locale)}
                  />
                </span>
              }
              value={money(assets.total, locale, 0, assets.currency)}
              meta={
                <>
                  <span>
                    {counted('partner.clients', assets.clients, locale)}
                    {' · '}
                    {counted('partner.funds', assets.funds, locale)}
                  </span>
                  {(assets.direct ?? 0) > 0 && (
                    // What clients show of their direct orders (D2 v133): counted while shown,
                    // and said to earn the firm nothing.
                    <span>
                      {counted('partner.direct.assets', assets.directClients ?? 0, locale, {
                        amount: money(assets.direct ?? 0, locale, 0, assets.currency),
                      })}
                    </span>
                  )}
                  {assets.navFrom && assets.navTo && (
                    <span>
                      {say('partner.nav.range', locale, {
                        from: day(assets.navFrom, locale),
                        to: day(assets.navTo, locale),
                      })}
                    </span>
                  )}
                </>
              }
              locale={locale}
            />
            <BarChart
              id="encours-fonds"
              title={t('partner.dashboard.assets.by_fund', locale)}
              note={t('partner.dashboard.assets.note', locale)}
              labelHeader={t('partner.dashboard.assets.fund', locale)}
              valueHeader={t('partner.dashboard.assets.value', locale)}
              single
              bars={assets.byFund.map((f) => ({
                label: f.name,
                value: f.value,
                display: money(f.value, locale, 0, f.currency),
                sub:
                  (f.direct ?? 0) > 0
                    ? say('partner.direct.of_which', locale, {
                        amount: money(f.direct ?? 0, locale, 0, f.currency),
                      })
                    : undefined,
              }))}
              locale={locale}
            />
          </div>
        )}
      </section>

      <section className="iv-box" aria-labelledby="activity">
        <div className="iv-box__head">
          <h2 id="activity" className="iv-box__title">
            {t('partner.dashboard.activity', locale)}
          </h2>
          <span className="iv-t-footnote iv-muted">
            {say('partner.dashboard.activity.since', locale, since)}
          </span>
        </div>
        {activity.length === 0 ? (
          <p className="iv-t-body iv-muted">{t('partner.dashboard.activity.empty', locale)}</p>
        ) : (
          <List className="par-badgeline">{activity}</List>
        )}
      </section>

      {/* D2 v159 `Main`: the views pinned from Claire's answers, whatever the scope above. */}
      <Suspense fallback={null}>
        <PinnedViewsSection audience="partner" locale={locale} />
      </Suspense>
    </div>
  )
}

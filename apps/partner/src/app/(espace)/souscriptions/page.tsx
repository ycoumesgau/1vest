import { type MessageKey, t } from '@1vest/i18n'
import {
  Age,
  Avatar,
  Badge,
  ButtonLink,
  DataTable,
  type Deal,
  EmptyState,
  OwnerBadge,
} from '@1vest/ui'
import NextLink from 'next/link'
import { SubsBoard, SubsTools } from '../../../components/subscriptions'
import { partner, type Request, type Subscription } from '../../../lib/core'
import {
  FINISHED,
  orderHref,
  PIPELINE_ORDER,
  SCOPE_PARAM,
  STATUS_TONE,
  scopeOf,
  scopeWord,
} from '../../../lib/dashboard'
import { isDirect } from '../../../lib/direct'
import { counted, day, daysSince, money, say, sayMaybe } from '../../../lib/format'
import { classLine, fundIndex } from '../../../lib/lines'
import { ownerOf } from '../../../lib/owner'
import { session } from '../../../lib/session'

/** Past three days in one status, the age turns amber (the canvas: 3 j and 5 j amber, 2 j not). */
const AMBER_DAYS = 3

/**
 * PAR-30 (D2 v115): the subscriptions in progress, by status (Kanban) or in a list; the scope
 * « Mes clients / Tout le cabinet » (Q10, as drawn), « Attendu de moi » and « Afficher les
 * terminées ». `?statut=` (from PAR-10's table) keeps one status.
 */
export default async function Subscriptions({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { me, locale, firmAdmin } = await session()
  const scope = scopeOf(query[SCOPE_PARAM], firmAdmin)
  const view = query.vue === 'liste' ? 'list' : 'board'
  const mineOnly = query.attendu === '1'
  const status =
    [...PIPELINE_ORDER, 'rejected', 'cancelled'].find((s) => s === query.statut) ?? null
  const finished = query.terminees === '1' || (status !== null && FINISHED.includes(status))

  // « Mes clients » is core's own rule (the clients the adviser is referent of or advises an
  // order of), read from PAR-20's list in that scope, so PAR-10 and PAR-30 count the same orders.
  const [all, funds, myClients] = await Promise.all([
    partner.subscriptions(),
    partner.funds(),
    scope === 'mine' ? partner.holders({ scope: 'mine' }) : Promise.resolve(null),
  ])
  const mineIds = new Set((myClients?.items ?? []).map((l) => l.id))
  const index = fundIndex(funds)
  // A fund closed to subscriptions is not in the catalogue: read on its own, for its name.
  const unknown = [...new Set(all.map((s) => s.fundId).filter((id) => !index.has(id)))]
  for (const fund of await Promise.all(unknown.map((id) => partner.fund(id)))) {
    if (fund) index.set(fund.id, fundIndex([fund]).get(fund.id) as never)
  }
  const inScope = all.filter((s) => s.holderId && (scope === 'firm' || mineIds.has(s.holderId)))
  const nameOf = (s: Subscription) => s.holderName ?? ''
  // Whose turn an order waiting on a request is: its addressee's.
  const asked = new Map<string, Request[]>(
    await Promise.all(
      inScope
        .filter((s) => s.ownerRole === 'request_addressee')
        .map(async (s) => [s.id, await partner.requests(s.id)] as const),
    ),
  )
  const owner = (s: Subscription) =>
    isDirect(s)
      ? { who: 'none' as const, label: t('partner.direct.owner.none', locale) }
      : ownerOf(s, me.user.id, locale, asked.get(s.id))
  const rows = inScope
    .filter((s) => finished || !FINISHED.includes(s.status))
    .filter((s) => !status || s.status === status)
    .filter((s) => !mineOnly || owner(s).who === 'me')
    // The orders in progress first, the longest in their status first; the finished ones after.
    .sort(
      (a, b) =>
        Number(FINISHED.includes(a.status)) - Number(FINISHED.includes(b.status)) ||
        a.statusChangedAt.localeCompare(b.statusChangedAt),
    )

  // Her own subscriptions (D2 v133) are listed with the firm's, never counted as its own.
  const current = inScope.filter((s) => !FINISHED.includes(s.status) && !isDirect(s))
  const invested = current.reduce((sum, s) => sum + (s.amount ?? 0), 0)
  const mine = rows.filter((s) => owner(s).who === 'me').length
  const statusLabel = (s: string) => sayMaybe(`status.partner.${s}`, locale) ?? s
  const direct = <Badge tone="plain">{t('partner.direct.badge', locale)}</Badge>
  const ownerBadge = (s: Subscription) => {
    // A line she subscribed alone waits on nobody here: « Aucune » (D2 v133).
    if (isDirect(s)) return <span className="iv-t-footnote iv-muted">{owner(s).label}</span>
    if (FINISHED.includes(s.status)) return null
    const o = owner(s)
    return <OwnerBadge owner={o.who === 'me' ? 'me' : 'other'} label={o.label} locale={locale} />
  }
  const age = (s: Subscription) => {
    if (isDirect(s)) return day(s.statusChangedAt, locale)
    if (FINISHED.includes(s.status)) return null
    const days = daysSince(s.statusChangedAt)
    return (
      <Age level={days >= AMBER_DAYS ? 'amber' : 'ok'} locale={locale}>
        {say('partner.subs.days', locale, { count: days })}
      </Age>
    )
  }
  const fundOf = (s: Subscription) => classLine(s.fundId, s.shareClassId, index, locale)
  const amountOf = (s: Subscription) =>
    s.amount === null ? t('partner.dash', locale) : money(s.amount, locale, 0, s.currency)
  const columns = [...PIPELINE_ORDER, 'rejected', 'cancelled']
    .filter((s) => finished || !FINISHED.includes(s))
    .filter((s) => !status || s === status)
  const allHref = `/souscriptions?${SCOPE_PARAM}=${scopeWord[scope]}`

  const tools = (
    <SubsTools
      view={view}
      scope={scope}
      mineOnly={mineOnly}
      finished={finished}
      labels={{
        view: t('partner.subs.view', locale),
        board: t('partner.subs.view.board', locale),
        list: t('partner.subs.view.list', locale),
        scope: t('partner.dashboard.scope', locale),
        mine: t('partner.dashboard.scope.mine', locale),
        firm: t('partner.dashboard.scope.firm', locale),
        mineOnly: t('partner.subs.mine_only', locale),
        finished: t('partner.subs.finished', locale),
      }}
    />
  )

  return (
    <div className="iv-vstack par-page par-page--subs">
      <div className="par-head">
        <p className="iv-t-body iv-muted">
          {counted('partner.subs.lead', current.length, locale, {
            amount: money(invested, locale, 0),
          })}
        </p>
        <ButtonLink as={NextLink} variant="primary" icon="add" href="/souscriptions/nouvelle">
          {t('partner.client.new_subscription', locale)}
        </ButtonLink>
      </div>
      {tools}
      {status && (
        <p className="iv-t-footnote iv-muted">
          {say('partner.subs.status_filter', locale, { status: statusLabel(status) })}{' '}
          <NextLink className="iv-link" href={allHref}>
            {t('partner.subs.show_all', locale)}
          </NextLink>
        </p>
      )}
      {rows.length === 0 ? (
        <EmptyState
          box
          icon="document"
          title={t(mineOnly ? 'partner.subs.none_mine' : 'partner.subs.none', locale)}
          action={
            mineOnly || status ? (
              <ButtonLink as={NextLink} variant="tertiary" href={allHref}>
                {t('partner.subs.show_all', locale)}
              </ButtonLink>
            ) : undefined
          }
        />
      ) : view === 'board' ? (
        <>
          <div className="par-board">
            <SubsBoard
              label={t('partner.subs.board', locale)}
              empty={t('partner.subs.empty_column', locale)}
              columns={columns.map((s) => ({
                status: statusLabel(s),
                deals: rows
                  .filter((r) => r.status === s)
                  .map(
                    (r): Deal => ({
                      id: r.id,
                      name: nameOf(r),
                      fund: fundOf(r),
                      amount: amountOf(r),
                      // Hers alone: no link to a tracking of the firm's (D2 v133).
                      href: isDirect(r) ? undefined : orderHref(r),
                      owner: isDirect(r) ? direct : ownerBadge(r),
                      age: age(r),
                      assignee:
                        r.adviserUserId === me.user.id ? (
                          <span className="iv-assignee">
                            <Avatar name={me.user.displayName} />
                          </span>
                        ) : null,
                    }),
                  ),
              }))}
              locale={locale}
            />
          </div>
          <p className="iv-t-footnote iv-muted">{t('partner.subs.note', locale)}</p>
        </>
      ) : (
        <DataTable
          id="souscriptions-table"
          caption={
            <>
              {t('partner.subs.caption', locale)}
              {mine > 0 && <small>{counted('partner.subs.caption.mine', mine, locale)}</small>}
              {rows.some(isDirect) && <small>{t('partner.direct.caption', locale)}</small>}
            </>
          }
          rowLink
          stack
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              key: 'client',
              header: t('partner.subs.col.client', locale),
              cell: (r) =>
                isDirect(r) ? (
                  nameOf(r)
                ) : (
                  <NextLink className="iv-link iv-rowlink" href={orderHref(r)}>
                    {nameOf(r)}
                  </NextLink>
                ),
            },
            { key: 'fund', header: t('partner.subs.col.fund', locale), cell: fundOf },
            {
              key: 'amount',
              header: t('partner.subs.col.amount', locale),
              numeric: true,
              cell: amountOf,
            },
            {
              key: 'status',
              header: t('partner.subs.col.status', locale),
              cell: (r) => (
                <>
                  <Badge tone={STATUS_TONE[r.status] ?? 'info'}>
                    {t(`status.partner.${r.status}` as MessageKey, locale)}
                  </Badge>
                  {isDirect(r) && (
                    <>
                      <br />
                      {direct}
                    </>
                  )}
                </>
              ),
            },
            {
              key: 'owner',
              header: t('partner.subs.col.owner', locale),
              cell: (r) => ownerBadge(r),
            },
            { key: 'since', header: t('partner.subs.col.since', locale), cell: age },
          ]}
          locale={locale}
        />
      )}
    </div>
  )
}

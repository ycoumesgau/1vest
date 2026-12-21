import { t } from '@1vest/i18n'
import { type RedemptionDetail, redemptionCalls } from '@1vest/portal/redemptions/server'
import {
  Amount,
  Badge,
  ButtonLink,
  DataTable,
  DemoTag,
  EmptyState,
  fill,
  formatPercent,
  List,
  ListItem,
  NextEvents,
} from '@1vest/ui'
import NextLink from 'next/link'
import { agendaItems, nextOf, ofName, plusDays, rowOf, todayOf } from '../../lib/agenda'
import { clientRecord } from '../../lib/client'
import { type Position, partner } from '../../lib/core'
import { fullyDirect } from '../../lib/direct'
import {
  day,
  feminine,
  holderName,
  isCompany,
  money,
  multiple,
  say,
  sayMaybe,
  signedMoney,
  units,
} from '../../lib/format'
import { requestRows } from '../../lib/redemption-requests'
import { session } from '../../lib/session'
import { ClientFigures } from '../figures'
import { RedemptionRequests } from './redemption-requests'
import '../redemption.css'
import './portefeuille.css'

/** The requests whose PAR-25 line reads their detail: a draft's save, a last day, a reason. */
const DETAILED: string[] = ['draft', 'awaiting_confirmation', 'partly_executed', 'not_executed']

const trend = (cents: number) => (cents > 0 ? 'up' : cents < 0 ? 'down' : 'flat')

/** PAR-25 (D2 v115): the client's figures, positions and latest operations, read only. */
export async function ClientPortfolioTab({
  id,
  detailed = false,
  scope = '',
}: {
  id: string
  detailed?: boolean
  /** Prefixes the ids of its boxes when several clients' tabs share a page (a household). */
  scope?: string
}) {
  const view = detailed ? 'detailed' : 'simple'
  const { me, locale } = await session()
  const record = await clientRecord(id)
  if (!record) return null
  const { holder } = record
  const name = holderName(holder)
  const female = feminine(holder)
  const today = todayOf()
  const [data, dated] = await Promise.all([
    partner.positions(id),
    // « Prochaines échéances » (D2 v153 `PAR-25`): hers, over the firm, whoever follows her.
    agendaItems({ scope: 'all', holderId: id, from: today, to: plusDays(today, 30) }),
  ])
  const positions = data?.positions ?? []
  if (!data || positions.length === 0) {
    return <EmptyState icon="portfolio" title={t('partner.portfolio.empty', locale)} />
  }
  const { totals } = data
  // « Préparer un rachat » (D2 v153 PAR-25): where the firm may ask one today, on the units it
  // advised; none on a position she bought alone (D2 v133).
  const calls = redemptionCalls('partner')
  const redeemable = new Set(
    (
      await Promise.all(
        positions
          .filter((p) => !fullyDirect(p))
          .map(async (p) => {
            // `core` failing on one class leaves PAR-25 readable, without the action.
            const terms = await calls.terms(id, p.shareClass.id).catch(() => null)
            return terms?.open && terms.nav && terms.availableScaled > 0 ? p.id : null
          }),
      )
    ).filter((p): p is string => p !== null),
  )
  // « Demandes de rachat » (D2 v180): the requests the firm prepared, some with their detail.
  // `core` failing leaves PAR-25 without them.
  const asked = await calls.list(id).catch(() => [])
  const details = new Map(
    (
      await Promise.all(
        asked
          .filter((l) => DETAILED.includes(l.status))
          .map((l) => calls.detail(l.id).catch(() => null)),
      )
    )
      .filter((d): d is RedemptionDetail => d !== null)
      .map((d) => [d.id, d] as const),
  )
  const requests = requestRows(
    asked,
    details,
    { id, female, company: isCompany(holder) },
    locale,
    detailed ? 'vue=detaillee' : '',
  )
  // « Distributions et rachats reçus » once a redemption is paid (D2 v180 6), with « dont … ».
  const redeemedLine = (cents: number) =>
    say('partner.portfolio.redeemed', locale, { amount: money(cents, locale) })
  const received =
    totals.redeemed > 0
      ? { label: t('partner.portfolio.received', locale), sub: redeemedLine(totals.redeemed) }
      : undefined
  const navs = positions
    .map((p) => p.nav?.date)
    .filter((d): d is string => Boolean(d))
    .sort()
  const from = navs[0] ? day(navs[0], locale) : ''
  const to = navs.length > 0 ? day(navs[navs.length - 1] as string, locale) : ''
  const fundLine = (p: Position) =>
    say('partner.share_class', locale, { fund: p.fund.name, code: p.shareClass.code })
  const rate = (bp: number | null) =>
    bp === null ? (
      <Amount unavailable={t('partner.portfolio.recent', locale)} locale={locale} />
    ) : (
      formatPercent(bp / 100, { locale })
    )
  const recent = positions.some((p) => p.yearlyReturnBp === null)
  const next = nextOf(dated ?? [], today)
  // The agenda filtered on her: in « Mes clients » when the session is her referent adviser;
  // otherwise over the firm, so that she is in it.
  const mine = holder.referentAdviserId === me.user.id
  const agendaHref = `/agenda?${mine ? '' : 'perimetre=cabinet&'}client=${encodeURIComponent(id)}`
  // A redemption not paid yet is not among them: « Dernières opérations » adds it once paid.
  const operations = positions
    .flatMap((p) => p.operations.filter((o) => !o.unpaid).map((o) => ({ o, p })))
    .sort((a, b) => b.o.valueDate.localeCompare(a.o.valueDate))
    .slice(0, 5)

  return (
    <>
      <ClientFigures
        title={t(female ? 'partner.portfolio.figures.f' : 'partner.portfolio.figures', locale)}
        view={view}
        // The kit writes « au {date} »: one date reads there, the latest; with NAVs of several
        // days, the value's sub-line and the note give them all, as INV-20 does.
        navDate={to}
        figures={{
          value: totals.value / 100,
          paid: totals.paidIn / 100,
          // « Distribué »: distributions and redemptions received (foundations 4.4).
          distributed: (totals.distributed + totals.redeemed) / 100,
          gain: totals.gain / 100,
          dpi: totals.dpi ?? 0,
          rvpi: totals.rvpi ?? 0,
          multiple: totals.multiple ?? 0,
          rate:
            totals.yearlyReturnBp === null ? 'too-recent' : { value: totals.yearlyReturnBp / 100 },
        }}
        received={received}
        spread={
          from && from !== to
            ? {
                sub: say('partner.portfolio.sub.value', locale, { from, to }),
                note: say('partner.portfolio.note.nav', locale, { from, to }),
              }
            : undefined
        }
        locale={locale}
      />

      <section className="iv-box" aria-labelledby={`${scope}positions`}>
        <div className="iv-box__head">
          <h2 id={`${scope}positions`} className="iv-box__title">
            {t('partner.portfolio.positions', locale)}
          </h2>
          <span className="iv-t-footnote iv-muted">
            {t(
              female
                ? 'partner.portfolio.positions.read_only.f'
                : 'partner.portfolio.positions.read_only',
              locale,
            )}
          </span>
        </div>
        <DataTable
          id={`${scope}positions-table`}
          caption={say('partner.portfolio.positions.caption', locale, { name })}
          hideCaption
          stack
          rows={positions}
          rowKey={(p) => p.id}
          columns={[
            {
              key: 'fund',
              header: t('partner.portfolio.col.fund', locale),
              cell: (p) => <b>{fundLine(p)}</b>,
              sub: (p) => {
                const meta = p.nav
                  ? say('partner.portfolio.position.meta', locale, {
                      status:
                        sayMaybe(`partner.portfolio.fund.${p.fund.status}`, locale) ??
                        p.fund.status,
                      date: day(p.nav.date, locale),
                    })
                  : null
                // A position she bought alone and shows (D2 v133): marked, and no action.
                if (!fullyDirect(p)) return meta
                return (
                  <>
                    {meta}
                    {meta && <br />}
                    <Badge tone="plain">{t('partner.direct.badge', locale)}</Badge>
                  </>
                )
              },
            },
            {
              key: 'units',
              header: t('partner.portfolio.col.units', locale),
              numeric: true,
              cell: (p) => units(p.unitsScaled, p.shareClass.unitDecimals, locale),
            },
            {
              key: 'value',
              header: t('partner.portfolio.col.value', locale),
              numeric: true,
              cell: (p) => money(p.value, locale),
            },
            {
              key: 'gain',
              header: t('partner.portfolio.col.gain', locale),
              numeric: true,
              cell: (p) => (
                <Amount trend={trend(p.gain)} locale={locale}>
                  {signedMoney(p.gain, locale)}
                </Amount>
              ),
            },
            {
              key: 'multiple',
              header: t('partner.portfolio.col.multiple', locale),
              numeric: true,
              cell: (p) => multiple(p.multiple, locale),
            },
            {
              key: 'rate',
              header: t('partner.portfolio.col.rate', locale),
              numeric: true,
              cell: (p) => rate(p.yearlyReturnBp),
            },
            ...(redeemable.size > 0
              ? [
                  {
                    key: 'actions',
                    header: t('partner.rach.actions', locale),
                    cell: (p: Position) =>
                      redeemable.has(p.id) ? (
                        <ButtonLink
                          as={NextLink}
                          href={`/clients/${encodeURIComponent(id)}/rachat?part=${encodeURIComponent(p.shareClass.id)}`}
                          variant="secondary"
                          size="sm"
                          className="iv-nowrap"
                        >
                          {t('partner.rach.prepare', locale)}
                        </ButtonLink>
                      ) : null,
                  },
                ]
              : []),
          ]}
          className={redeemable.size > 0 ? 'par-pos-redeem' : undefined}
          total={{
            label: t('partner.portfolio.total', locale),
            values: {
              value: money(totals.value, locale),
              gain: signedMoney(totals.gain, locale),
              multiple: multiple(totals.multiple, locale),
              rate: rate(totals.yearlyReturnBp),
            },
          }}
          locale={locale}
        />
        {positions.some(fullyDirect) && (
          <p className="iv-t-footnote iv-muted">{t('partner.direct.no_action', locale)}</p>
        )}
        <p className="iv-t-footnote iv-muted">
          {t(
            received ? 'partner.portfolio.gain.note.received' : 'partner.portfolio.gain.note',
            locale,
          )}
        </p>
        {recent && (
          <p className="iv-t-footnote iv-muted">{t('partner.portfolio.recent.note', locale)}</p>
        )}
      </section>

      {view === 'detailed' && (
        <section className="iv-box" aria-labelledby={`${scope}detail`}>
          <div className="iv-box__head">
            <h2 id={`${scope}detail`} className="iv-box__title">
              {t('partner.portfolio.detail', locale)}
            </h2>
          </div>
          <DataTable
            id={`${scope}detail-table`}
            caption={say('partner.portfolio.detail.caption', locale, { name })}
            hideCaption
            density="compact"
            stack
            rows={positions}
            rowKey={(p) => p.id}
            columns={[
              {
                key: 'fund',
                header: t('partner.portfolio.col.fund', locale),
                cell: fundLine,
              },
              {
                key: 'paid',
                header: t('partner.portfolio.col.paid', locale),
                numeric: true,
                cell: (p) => money(p.paidIn, locale),
              },
              {
                key: 'distributed',
                header: t(
                  received ? 'partner.portfolio.received' : 'partner.portfolio.col.distributed',
                  locale,
                ),
                numeric: true,
                cell: (p) => money(p.distributed + p.redeemed, locale),
                // « dont … de rachats » on a redeemed fund's row only.
                sub: (p) => (p.redeemed > 0 ? redeemedLine(p.redeemed) : null),
              },
              {
                key: 'value',
                header: t('partner.portfolio.col.units_value', locale),
                numeric: true,
                cell: (p) => money(p.value, locale),
              },
              {
                key: 'dpi',
                header: t('partner.portfolio.col.dpi', locale),
                numeric: true,
                cell: (p) => multiple(p.dpi, locale),
              },
              {
                key: 'rvpi',
                header: t('partner.portfolio.col.rvpi', locale),
                numeric: true,
                cell: (p) => multiple(p.rvpi, locale),
              },
              {
                key: 'tvpi',
                header: t('partner.portfolio.col.tvpi', locale),
                numeric: true,
                cell: (p) => multiple(p.multiple, locale),
              },
            ]}
            total={{
              label: t('partner.portfolio.total', locale),
              values: {
                paid: money(totals.paidIn, locale),
                distributed: money(totals.distributed + totals.redeemed, locale),
                value: money(totals.value, locale),
                dpi: multiple(totals.dpi, locale),
                rvpi: multiple(totals.rvpi, locale),
                tvpi: multiple(totals.multiple, locale),
              },
            }}
            locale={locale}
          />
          <p className="iv-t-footnote iv-muted">
            {say('partner.portfolio.detail.note', locale, { from, to })}
          </p>
        </section>
      )}

      <RedemptionRequests rows={requests} name={name} scope={scope} locale={locale} />

      <div className="par-grid2 par-portfolio__end">
        {dated && (
          <NextEvents
            level={2}
            events={next.rows.map((i) => rowOf(i, false, locale, false))}
            calendarHref={agendaHref}
            calendarLabel={t('partner.agenda.next.calendar', locale)}
            listLabel={say('partner.agenda.next.of', locale, { ofName: ofName(name, locale) })}
            linkAs={NextLink}
            locale={locale}
          />
        )}
        <section className="iv-box" aria-labelledby={`${scope}operations`}>
          <div className="iv-box__head">
            <h2 id={`${scope}operations`} className="iv-box__title">
              {t('partner.portfolio.operations', locale)}
            </h2>
          </div>
          <List>
            {operations.map(({ o, p }) => {
              const date = day(o.valueDate, locale)
              const line = say('partner.share_class', locale, {
                fund: p.fund.shortName ?? p.fund.name,
                code: p.shareClass.code,
              })
              const single = p.operations.filter((x) => x.type === 'subscription').length === 1
              const subscription = o.type === 'subscription'
              // A paid redemption reads as a subscription does: « VCE 3, part A · 50 parts ».
              const withUnits = subscription || o.type === 'redemption'
              // « Rachat, le … » as D2 v180 6 titles a paid redemption.
              const label = sayMaybe(
                `partner.portfolio.operation.${o.type === 'redemption' ? 'redemption.on' : o.type}`,
                locale,
              )
              const title = label
                ? fill(label, { date })
                : say('partner.portfolio.operation.other', locale, { date })
              const meta =
                subscription && single && p.entryFees > 0
                  ? say('partner.portfolio.operation.meta.fees', locale, {
                      line,
                      units: units(o.unitsScaled, p.shareClass.unitDecimals, locale),
                      fees: money(p.entryFees, locale),
                    })
                  : withUnits
                    ? say('partner.portfolio.operation.meta', locale, {
                        line,
                        units: units(o.unitsScaled, p.shareClass.unitDecimals, locale),
                      })
                    : p.fund.name
              const amount = subscription && single ? o.amount + p.entryFees : o.amount
              return (
                <ListItem
                  key={o.id}
                  title={title}
                  meta={meta}
                  trail={
                    <>
                      {fullyDirect(p) && (
                        <Badge tone="plain">{t('partner.direct.badge', locale)}</Badge>
                      )}
                      {o.example && <DemoTag locale={locale} />}
                      <Amount locale={locale}>{money(amount, locale, 2, o.currency)}</Amount>
                    </>
                  }
                />
              )
            })}
          </List>
        </section>
      </div>
    </>
  )
}

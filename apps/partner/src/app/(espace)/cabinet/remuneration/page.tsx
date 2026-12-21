import '../cabinet.css'
import type { Locale, MessageKey } from '@1vest/i18n'
import { core } from '@1vest/portal/server'
import { Badge, ButtonLink, DataTable, EmptyState, Icon, ListItem, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { FirmTabs } from '../../../../components/firm'
import {
  type FirmView,
  type HoldReason,
  partner,
  type RemunerationView,
  type StatementRow,
} from '../../../../lib/core'
import { counted, day, money, say } from '../../../../lib/format'
import {
  bpRate,
  fromTo,
  HOLD_ORDER,
  holdAction,
  percent,
  quarterList,
  quarterName,
} from '../../../../lib/pay'
import { session } from '../../../../lib/session'

type Asset = RemunerationView['assets'][number]

/**
 * PAR-52 « Rémunération » (D2 v145 « PAR-52 », « PAR-52 · États »): what 1vest pays the firm,
 * for its head only. An adviser who opens the link reads who follows it (state 5). The rates
 * are the demonstration's, under each fund's published maximum.
 */
export default async function Remuneration() {
  const { locale } = await session()
  const [answer, firm, profiles] = await Promise.all([
    partner.remuneration(),
    partner.firm(),
    core.profiles('partner'),
  ])
  if (answer.status === 403) return <Reserved firm={firm} locale={locale} />
  if (answer.status !== 200) notFound()
  const view = answer.body
  // « Hélianthe Patrimoine · vous êtes dirigeante du cabinet. », worded as on PAR-60.
  const me = firm?.team.find((m) => m.me)
  const civility = (profiles.body.items ?? []).find((p) => p.userId === me?.userId)?.civility
  const unpaid = view.statements.filter((s) => s.status !== 'paid')
  const held = unpaid.find((s) => s.holdReasons.includes('attestation_missing'))
  // D2 v147 (d): one banner per reason, in its table's order.
  const reasons = HOLD_ORDER.filter(
    (r) =>
      unpaid.some((s) => s.holdReasons.includes(r)) ||
      (r === 'bank_details_unverified' && view.bankToConfirm !== null) ||
      (r === 'agreement_not_in_force' && view.agreement?.status === 'suspended'),
  )
  const toValidate = new Set(view.waiting.invoices.map((i) => i.statementId))
  const period = fromTo(view.current.start, view.current.end, locale)

  return (
    <div className="iv-vstack par-page par-pay">
      <div className="par-head">
        <p className="iv-t-body iv-muted">
          {say(`partner.firm.lead.firm_admin.${civility === 'Mme' ? 'f' : 'm'}`, locale, {
            firm: view.firm.name,
          })}
        </p>
      </div>
      <FirmTabs locale={locale} />
      <p className="iv-t-body iv-muted">
        {view.agreement
          ? say('partner.pay.lead', locale, {
              firm: view.firm.name,
              date: day(view.agreement.startsOn, locale),
            })
          : say('partner.pay.lead.none', locale, { firm: view.firm.name })}
      </p>

      {reasons.map((reason) => (
        <Banner
          key={reason}
          reason={reason}
          view={view}
          held={held}
          toValidate={held ? toValidate.has(held.id) : false}
          locale={locale}
        />
      ))}

      <div className="par-pay__figures">
        <div className="iv-summary iv-summary--card iv-summary--wide">
          <p className="iv-summary__label">{say('partner.pay.current', locale)}</p>
          <p className="iv-summary__value">{money(view.current.amount, locale, 0)}</p>
          <p className="iv-summary__meta">
            <span>
              {view.assets.length === 0
                ? say('partner.pay.current.meta.none', locale, period)
                : say('partner.pay.current.meta', locale, period)}
            </span>
          </p>
        </div>
        <Figure
          label={say('partner.pay.paid', locale, { year: view.paidThisYear.year })}
          value={money(view.paidThisYear.amount, locale)}
          meta={
            view.paidThisYear.quarters.length === 0
              ? say('partner.pay.paid.meta.none', locale)
              : say(
                  view.paidThisYear.quarters.length === 1
                    ? 'partner.pay.paid.meta.one'
                    : 'partner.pay.paid.meta.many',
                  locale,
                  { quarters: quarterList(view.paidThisYear.quarters, locale) },
                )
          }
        />
        <Figure
          label={say('partner.pay.fees', locale, { year: view.entryFees.year })}
          value={money(view.entryFees.amount, locale)}
          meta={
            view.entryFees.count === 0
              ? say('partner.pay.fees.meta.none', locale)
              : counted('partner.pay.fees.meta', view.entryFees.count, locale)
          }
        />
      </div>

      <Waiting view={view} locale={locale} />
      <Statements view={view} locale={locale} />
      <Assets view={view} locale={locale} />
    </div>
  )
}

/** A banner for one reason the firm's payments wait (D2 v147, PAR-52 d and e). */
function Banner({
  reason,
  view,
  held,
  toValidate,
  locale,
}: {
  reason: HoldReason
  view: RemunerationView
  held: StatementRow | undefined
  toValidate: boolean
  locale: Locale
}) {
  const action = holdAction(reason)
  const actions = action && (
    <ButtonLink as={NextLink} href={action.href} variant="secondary" size="sm">
      {say(action.label, locale)}
    </ButtonLink>
  )
  if (reason === 'attestation_missing') {
    const year = view.waiting.attestation?.year ?? held?.period.year
    return (
      <StatusBanner
        tone="warning"
        wide
        title={say('partner.pay.banner.attestation', locale, {
          period: held ? quarterName(held.period, locale) : '',
          year: year ?? '',
        })}
        // D2 v147 `PAR-52-etats-suite`, « d (suite) »: « Préparer l'attestation » opens PAR-62.
        actions={
          year ? (
            <ButtonLink as={NextLink} href={`/attestation/${year}`} variant="primary" size="sm">
              {say('partner.attest.prepare', locale)}
            </ButtonLink>
          ) : undefined
        }
        locale={locale}
      >
        {toValidate && held && (
          <>
            {' '}
            {say('partner.pay.banner.attestation.invoice', locale, {
              date: day(held.issuedOn, locale),
            })}
          </>
        )}
      </StatusBanner>
    )
  }
  const [title, text] =
    reason === 'bank_details_unverified'
      ? [
          say('partner.pay.banner.bank', locale),
          view.bankToConfirm?.changedOn
            ? say('partner.pay.banner.bank.text', locale, {
                date: day(view.bankToConfirm.changedOn, locale),
              })
            : say('partner.pay.banner.bank.text.undated', locale),
        ]
      : reason === 'agreement_not_in_force'
        ? [
            say('partner.pay.banner.suspended', locale),
            say('partner.pay.banner.suspended.text', locale),
          ]
        : [
            say('partner.pay.banner.registration', locale),
            say('partner.pay.banner.registration.text', locale),
          ]
  return (
    <StatusBanner tone="warning" wide title={title} actions={actions} locale={locale}>
      {' '}
      {text}
    </StatusBanner>
  )
}

function Figure({ label, value, meta }: { label: string; value: string; meta: string }) {
  return (
    <div className="iv-box">
      <p className="iv-t-footnote iv-muted">{label}</p>
      <p className="iv-t-title-2 par-pay__figure">{value}</p>
      <p className="iv-t-footnote iv-muted par-pay__figure-meta">{meta}</p>
    </div>
  )
}

/** « Ce qui attend le cabinet »: the yearly attestation, the invoices to validate. */
function Waiting({ view, locale }: { view: RemunerationView; locale: Locale }) {
  const { attestation, invoices } = view.waiting
  const count = (attestation ? 1 : 0) + invoices.length
  const next = view.nextStatement
  return (
    <section className="iv-box" aria-labelledby="par-pay-waiting">
      <div className="iv-box__head">
        <h2 id="par-pay-waiting" className="iv-box__title">
          {say('partner.pay.waiting', locale)}
        </h2>
        {count > 0 && <Badge tone="info">{String(count)}</Badge>}
      </div>
      {count === 0 ? (
        // D2 v147 (c): the block stays and says so, with the next statement's day.
        <p className="iv-note">
          <Icon name="check-circle" />
          <span>
            {say('partner.pay.waiting.nothing', locale, {
              period: quarterName(next.period, locale),
              date: day(next.issuedOn, locale),
            })}
          </span>
        </p>
      ) : (
        <ul className="iv-list">
          {attestation && (
            // The row opens PAR-62 « Attestation annuelle » (D2 v147 PAR-52).
            <ListItem
              icon="fact-check"
              href={`/attestation/${attestation.year}`}
              linkAs={NextLink}
              title={say('partner.pay.waiting.attestation', locale)}
              meta={say('partner.pay.waiting.attestation.meta', locale, { year: attestation.year })}
            />
          )}
          {invoices.map((i) => (
            <ListItem
              key={i.statementId}
              icon="document"
              href={`/cabinet/remuneration/${i.statementId}`}
              linkAs={NextLink}
              title={say('partner.pay.waiting.invoice', locale)}
              meta={say('partner.pay.waiting.invoice.meta', locale, {
                period: quarterName(i.period, locale),
              })}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** The statement's state in words: its step, or « En attente » and why. */
export function statementState(s: StatementRow, locale: Locale) {
  // D2 v153 (`PAR-53-refus-etats`, state 4): the firm's invoice refused, another one awaited.
  if (s.status === 'issued' && s.refusedAt)
    return {
      tone: 'error' as const,
      label: say('partner.refused.invoice.badge', locale),
      detail: say('partner.refused.invoice.row', locale, { date: day(s.refusedAt, locale) }),
    }
  const reasons = HOLD_ORDER.filter((r) => s.holdReasons.includes(r))
  if (reasons.length > 0 && s.status !== 'paid')
    return {
      tone: 'warning' as const,
      label: say('partner.pay.status.held', locale),
      // D2 v147 (d): one line per reason under the badge.
      detail: reasons.map((r, i) => (
        <span key={r} className="par-pay__reason">
          {i > 0 && <br />}
          {say(`partner.pay.hold.${r}` as MessageKey, locale)}
        </span>
      )),
    }
  return {
    tone: s.status === 'paid' ? ('success' as const) : ('info' as const),
    label: say(`partner.pay.status.${s.status}` as MessageKey, locale),
    detail:
      s.status === 'paid' && s.paidOn
        ? say('partner.pay.statements.paid_on', locale, { date: day(s.paidOn, locale) })
        : null,
  }
}

function Statements({ view, locale }: { view: RemunerationView; locale: Locale }) {
  return (
    <section className="iv-box" aria-labelledby="par-pay-statements">
      <div className="iv-box__head">
        <h2 id="par-pay-statements" className="iv-box__title">
          {say('partner.pay.statements', locale)}
        </h2>
        <span className="iv-t-footnote iv-muted">{say('partner.pay.statements.hint', locale)}</span>
      </div>
      {view.statements.length === 0 ? (
        <EmptyState
          icon="document"
          headingLevel="h3"
          title={say('partner.pay.statements.none', locale)}
        >
          {say('partner.pay.statements.none.text', locale, {
            period: quarterName(view.nextStatement.period, locale),
            date: day(view.nextStatement.issuedOn, locale),
          })}
        </EmptyState>
      ) : (
        <DataTable
          id="par-pay-statements-t"
          caption={say('partner.pay.statements', locale)}
          hideCaption
          rowHead
          rowLink
          rows={view.statements}
          rowKey={(s) => s.id}
          columns={[
            {
              key: 'period',
              header: say('partner.pay.statements.col.period', locale),
              cell: (s) => (
                <NextLink className="iv-link iv-rowlink" href={`/cabinet/remuneration/${s.id}`}>
                  {quarterName(s.period, locale)}
                </NextLink>
              ),
              sub: (s) =>
                s.startsOn
                  ? say('partner.pay.statements.since', locale, { date: day(s.startsOn, locale) })
                  : null,
            },
            {
              key: 'issued',
              header: say('partner.pay.statements.col.issued', locale),
              cell: (s) => day(s.issuedOn, locale),
            },
            {
              key: 'amount',
              header: say('partner.pay.statements.col.amount', locale),
              numeric: true,
              cell: (s) => money(s.amountBeforeTax, locale),
            },
            {
              key: 'state',
              header: say('partner.pay.statements.col.state', locale),
              cell: (s) => {
                const state = statementState(s, locale)
                return <Badge tone={state.tone}>{state.label}</Badge>
              },
              sub: (s) => statementState(s, locale).detail,
            },
          ]}
          locale={locale}
        />
      )}
      <p className="iv-t-footnote iv-muted par-pay__note">
        {say('partner.pay.statements.note', locale)}
      </p>
    </section>
  )
}

/**
 * « 45 % des frais de gestion de 1,80 % par an »: the share of the fee rounded to the whole
 * percent, the explanation of a rate kept in basis points (86 bp of 1,80 % reads « 48 % »).
 */
const agreementRate = (a: Asset, locale: Locale) =>
  say('partner.pay.rate.agreement', locale, {
    share: percent(Math.round((a.rateBp / a.rule.feeBp) * 100), locale, 0, false),
    fee: bpRate(a.rule.feeBp, locale),
  })

/** « 50 % au plus », « 36 % au plus au nominatif pur, jusqu'au 31/12/2027 ». */
function ruleRate(a: Asset, locale: Locale) {
  const r = a.rule
  const max = percent(r.maxBp / 100, locale, 1, false)
  if (r.pureRegisteredBp !== null && r.validUntil)
    return say(
      r.isMaximum ? 'partner.pay.rate.rule.pure.max' : 'partner.pay.rate.rule.pure.exact',
      locale,
      {
        rate: percent(r.pureRegisteredBp / 100, locale, 1, false),
        date: day(r.validUntil, locale),
      },
    )
  return say(r.isMaximum ? 'partner.pay.rate.rule.max' : 'partner.pay.rate.rule.exact', locale, {
    max,
  })
}

function Assets({ view, locale }: { view: RemunerationView; locale: Locale }) {
  const period = fromTo(view.current.start, view.current.end, locale)
  return (
    <section className="iv-box" aria-labelledby="par-pay-assets">
      <div className="iv-box__head">
        <h2 id="par-pay-assets" className="iv-box__title">
          {say('partner.pay.assets', locale)}
        </h2>
        <Badge tone="plain">{say('partner.pay.assets.badge', locale)}</Badge>
      </div>
      {view.assets.length === 0 ? (
        <EmptyState
          icon="trending-up"
          headingLevel="h3"
          title={say('partner.pay.assets.none', locale)}
        >
          {say('partner.pay.assets.none.text', locale)}
        </EmptyState>
      ) : (
        <DataTable
          id="par-pay-assets-t"
          caption={say('partner.pay.assets.caption', locale)}
          hideCaption
          fixed
          rows={view.assets}
          rowKey={(a) => a.shareClassId}
          columns={[
            {
              key: 'class',
              header: say('partner.pay.assets.col.class', locale),
              width: '196px',
              cell: (a) => (
                <b>
                  {say('partner.pay.class', locale, {
                    fund: a.fundShortName,
                    code: a.classCode,
                  })}
                </b>
              ),
            },
            {
              key: 'base',
              header: say('partner.pay.assets.col.base', locale),
              width: '168px',
              cell: (a) =>
                say(`partner.pay.base.${a.rule.base}` as MessageKey, locale, {
                  date: a.navDate ? day(a.navDate, locale) : '',
                }),
            },
            {
              key: 'amount',
              header: say('partner.pay.assets.col.amount', locale),
              width: '140px',
              numeric: true,
              cell: (a) => money(a.baseAmount, locale),
            },
            {
              key: 'agreement',
              header: say('partner.pay.assets.col.agreement', locale),
              cell: (a) => agreementRate(a, locale),
            },
            {
              key: 'rule',
              header: say('partner.pay.assets.col.rule', locale),
              width: '196px',
              cell: (a) => ruleRate(a, locale),
            },
            {
              key: 'current',
              header: say('partner.pay.assets.col.current', locale),
              width: '128px',
              numeric: true,
              cell: (a) => money(a.amount, locale),
            },
          ]}
          total={{
            label: say('partner.pay.assets.total', locale, period),
            span: 5,
            values: { current: money(view.current.amount, locale) },
          }}
          locale={locale}
        />
      )}
      <p className="iv-t-footnote iv-muted par-pay__note">
        {say('partner.pay.assets.note', locale)}
      </p>
    </section>
  )
}

/** D2 PAR-52 · États, state 5: an adviser opens the link (PAR-53's too). */
export function Reserved({ firm, locale }: { firm: FirmView | null; locale: Locale }) {
  const head = firm?.team.find((m) => m.role === 'firm_admin')
  return (
    <div className="iv-vstack par-page par-pay">
      <EmptyState box icon="lock" title={say('partner.pay.reserved', locale)}>
        {head ? say('partner.pay.reserved.text', locale, { head: head.name }) : null}
      </EmptyState>
    </div>
  )
}

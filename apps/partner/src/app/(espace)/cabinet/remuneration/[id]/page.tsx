import '../../cabinet.css'
import type { Locale, MessageKey } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { DocumentLine, DocumentOpen, DocumentShelf } from '@1vest/portal/documents'
import {
  Badge,
  ButtonLink,
  DocumentRow,
  KeyValue,
  Statement,
  type StatementStage,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { DepositInvoice } from '../../../../../components/deposit-invoice'
import { ValidateInvoice } from '../../../../../components/validate-invoice'
import { partner, type StatementView } from '../../../../../lib/core'
import { clock, day, money, say } from '../../../../../lib/format'
import {
  bpRate,
  HOLD_ORDER,
  holdAction,
  ofFirm,
  percent,
  quarterName,
} from '../../../../../lib/pay'
import { session } from '../../../../../lib/session'
import { validateInvoice } from '../actions'
import { Reserved } from '../page'

const STAGE: Record<StatementView['status'], StatementStage> = {
  issued: 'issued',
  invoice_received: 'invoice',
  approved: 'approved',
  paid: 'paid',
}

/**
 * PAR-53 « Relevé de rétrocessions » (D2 v145 « PAR-53 », « PAR-53 · États »): one quarter's
 * statement of the firm, for its head, its lines by fund and unit then by client, the invoice
 * 1vest drew up in the firm's name to validate, and how the account is paid.
 */
export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ validation?: string }>
}) {
  const { id } = await params
  const { validation } = await searchParams
  const { locale } = await session()
  const answer = await partner.statement(id)
  // D2 PAR-52 · États, state 5: an adviser who is not the head reads who follows it.
  if (answer.status === 403) return <Reserved firm={await partner.firm()} locale={locale} />
  if (answer.status !== 200) notFound()
  const s = answer.body
  const period = quarterName(s.period, locale)
  const reasons = HOLD_ORDER.filter((r) => s.holdReasons.includes(r))
  const held = reasons.length > 0 && s.status !== 'paid'
  const attestationYear = s.period.year
  const refusal = s.status === 'issued' ? (s.refusal ?? null) : null
  // D2 v213 PAR-visionneuse: the statement's invoices open in the viewer, whose arrows go through
  // the invoice and the firm's refused one.
  const ours = invoiceHrefOf(s)
  const shelf = [
    ...(ours
      ? [
          {
            href: ours,
            title: say('partner.pay.invoice.title', locale, { number: s.invoice.number }),
            meta: period,
            made: s.invoice.issuer !== 'firm',
          },
        ]
      : []),
    ...(refusal?.documentId
      ? [
          {
            href: storedHref(refusal.documentId),
            title: refusedTitle(refusal, locale),
            meta: period,
          },
        ]
      : []),
  ]

  return (
    <DocumentShelf documents={shelf} locale={locale}>
      <div className="iv-vstack par-page par-stmt">
        <PageTitle title={say('partner.pay.title', locale)} />
        <PageCrumb
          items={[
            { label: say('partner.firm.title', locale), href: '/cabinet' },
            { label: say('partner.pay.title', locale), href: '/cabinet/remuneration' },
          ]}
          current={period}
        />
        <div className="iv-pagecols">
          <div className="iv-pagecols__main iv-vstack par-stmt__main">
            <Validation outcome={validation} s={s} locale={locale} />
            <Statement
              id="par-stmt"
              level={2}
              period={period}
              stage={STAGE[s.status]}
              held={held}
              from={day(s.period.start, locale)}
              to={day(s.period.end, locale)}
              issued={day(s.issuedOn, locale)}
              number={say('partner.pay.statement.number', locale, { number: s.number })}
              badge={
                refusal
                  ? { tone: 'error', label: say('partner.refused.invoice.badge', locale) }
                  : undefined
              }
              pdfHref={`/cabinet/remuneration/${encodeURIComponent(s.id)}/pdf`}
              sheetHref={`/cabinet/remuneration/${encodeURIComponent(s.id)}/tableur`}
              notice={
                held || refusal ? (
                  <div className="iv-vstack par-stmt__notices">
                    {refusal && <Refused refusal={refusal} locale={locale} />}
                    {(held ? reasons : []).map((r) => (
                      <Notice key={r} reason={r} s={s} locale={locale} />
                    ))}
                  </div>
                ) : undefined
              }
              caption={say('partner.pay.statement.caption', locale)}
              whoHeader={say('partner.pay.statement.who', locale)}
              groups={s.groups.map((g) => ({
                key: g.shareClassId,
                label: say('partner.pay.class', locale, { fund: g.fundName, code: g.classCode }),
                sub: say(`partner.pay.statement.group.${g.base}` as MessageKey, locale, {
                  date: day(s.period.end, locale),
                  rate: bpRate(g.rateBp, locale),
                }),
                subtotal: money(g.subtotal, locale),
                lines: g.lines.map((l) => ({
                  key: `${g.shareClassId}:${l.holderId}`,
                  client: l.name,
                  note: [
                    l.via
                      ? say('partner.pay.statement.via', locale, { company: l.via })
                      : say('partner.pay.statement.own', locale),
                    l.since &&
                      say('partner.pay.statement.since', locale, { date: day(l.since, locale) }),
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  base: money(l.baseAmount, locale),
                  rate: bpRate(l.rateBp, locale),
                  days: String(l.days),
                  amount: money(l.amount, locale),
                })),
              }))}
              totals={{
                net: money(s.amountBeforeTax, locale),
                lines: s.lineCount,
                ...(s.vatBp > 0
                  ? {
                      vat: {
                        rate: percent(s.vatBp / 100, locale, 2, false),
                        amount: money(s.vat, locale),
                        gross: money(s.amountWithTax, locale),
                      },
                    }
                  : {}),
              }}
              actions={actionsOf(s, locale)}
              locale={locale}
            />
          </div>
          <aside
            className="iv-pagecols__side iv-vstack par-stmt__side"
            aria-label={say('partner.pay.side', locale)}
          >
            <Invoice s={s} attestationYear={attestationYear} locale={locale} />
            <Payment s={s} locale={locale} />
            <Calculation s={s} locale={locale} />
          </aside>
        </div>
      </div>
    </DocumentShelf>
  )
}

type Refusal = NonNullable<StatementView['refusal']>

/**
 * « Facture refusée » (D2 v153 `PAR-53-refus-etats`, state 1): 1vest refused the invoice the firm
 * deposited; the reason as 1vest typed it, and the statement back to « Émis ».
 */
function Refused({ refusal, locale }: { refusal: Refusal; locale: Locale }) {
  const date = day(refusal.at, locale)
  return (
    <StatusBanner
      tone="error"
      wide
      title={
        refusal.number
          ? say('partner.refused.invoice.title', locale, { number: refusal.number, date })
          : say('partner.refused.invoice.title.nonumber', locale, { date })
      }
      locale={locale}
    >
      <br />
      {say('partner.refused.invoice.reason', locale, { reason: refusal.reason })}
      <br />
      {say('partner.refused.invoice.back', locale)}
    </StatusBanner>
  )
}

/** One reason the payment waits, and what the firm may already do (D2 PAR-53; v147 f). */
function Notice({
  reason,
  s,
  locale,
}: {
  reason: StatementView['holdReasons'][number]
  s: StatementView
  locale: Locale
}) {
  const action = holdAction(reason)
  return (
    <StatusBanner
      tone="warning"
      wide
      title={say(`partner.pay.notice.${reason}` as MessageKey, locale)}
      actions={
        reason === 'attestation_missing' ? (
          // « Préparer l'attestation » opens PAR-62 (D2 v148 `PAR-62-suite`, state 1).
          <ButtonLink
            as={NextLink}
            href={`/attestation/${s.period.year}`}
            variant="primary"
            size="sm"
          >
            {say('partner.attest.prepare', locale)}
          </ButtonLink>
        ) : (
          action && (
            <ButtonLink as={NextLink} href={action.href} variant="secondary" size="sm">
              {say(action.label, locale)}
            </ButtonLink>
          )
        )
      }
      locale={locale}
    >
      <br />
      {reason === 'bank_details_unverified' && s.payment.refusedAt
        ? say('partner.refused.payment.hold', locale)
        : say(`partner.pay.notice.${reason}.text` as MessageKey, locale, { year: s.period.year })}
      {s.status === 'issued' && validatable(s) && (
        <> {say('partner.pay.notice.attestation_missing.validate', locale)}</>
      )}
    </StatusBanner>
  )
}

/** 1vest's own invoice, under the self-billing mandate, once the VAT regime is known. */
const validatable = (s: StatementView) =>
  s.invoice.issuer === 'onevest' &&
  s.invoice.mode === 'self_billing' &&
  s.payment.vatRegime !== null

/** What came of « Valider la facture » when the statement had changed (D2 v147, g1 and g2). */
function Validation({
  outcome,
  s,
  locale,
}: {
  outcome: string | undefined
  s: StatementView
  locale: Locale
}) {
  if (outcome === 'deja' && s.status !== 'issued')
    return (
      <StatusBanner
        tone="info"
        wide
        title={say('partner.pay.validate.already', locale)}
        locale={locale}
      >
        {' '}
        {say('partner.pay.validate.already.text', locale)}
      </StatusBanner>
    )
  if (outcome === 'deposee' || outcome === 'sans-tva' || outcome === 'close')
    return (
      <StatusBanner
        tone="error"
        wide
        title={say('partner.pay.validate.closed', locale)}
        locale={locale}
      >
        {outcome !== 'close' && (
          <>
            {' '}
            {say(
              outcome === 'deposee'
                ? 'partner.pay.validate.closed.firm_invoice'
                : 'partner.pay.validate.closed.billing_missing',
              locale,
            )}
          </>
        )}
      </StatusBanner>
    )
  return null
}

function actionsOf(s: StatementView, locale: Locale) {
  switch (s.status) {
    case 'issued':
      // The firm deposited its own invoice: 1vest reviews that one (D2 v147, g2).
      if (s.invoice.issuer === 'firm')
        return s.invoice.documentId
          ? {
              text: null,
              buttons: (
                <DocumentOpen
                  href={storedHref(s.invoice.documentId)}
                  className="iv-button iv-button--secondary"
                  locale={locale}
                >
                  {say('partner.pay.invoice.deposited', locale)}
                </DocumentOpen>
              ),
            }
          : undefined
      {
        // « Déposer ma facture » stays whatever the self-billed invoice's state (D2 v147, g3, h2).
        const refusal = s.refusal ?? null
        const deposit = (
          <DepositInvoice
            statementId={s.id}
            amountWithTax={s.amountWithTax}
            vat={s.vat}
            locale={locale}
            refused={refusal}
          />
        )
        // 1vest refused the firm's invoice: both ways come back, the new deposit first (D2 v153).
        if (refusal && validatable(s))
          return {
            text: say('partner.refused.invoice.actions', locale),
            buttons: (
              <ValidateInvoice
                statementId={s.id}
                action={validateInvoice}
                refused
                after={deposit}
                locale={locale}
              />
            ),
          }
        // No VAT regime yet: no invoice to validate (D2 v147, h2).
        if (!validatable(s)) return { text: null, buttons: deposit }
        return {
          text: say('partner.pay.actions.issued', locale),
          buttons: (
            <ValidateInvoice
              statementId={s.id}
              action={validateInvoice}
              locale={locale}
              before={
                <>
                  {deposit}
                  <DocumentOpen
                    href={oursHref(s)}
                    className="iv-button iv-button--secondary"
                    locale={locale}
                  >
                    {say('partner.pay.view_invoice', locale)}
                  </DocumentOpen>
                </>
              }
            />
          ),
        }
      }
    case 'approved':
      return { text: say('partner.pay.actions.approved', locale) }
    case 'paid':
      return s.paidOn && s.payment.ibanEnd
        ? {
            text: say('partner.pay.actions.paid', locale, {
              date: day(s.paidOn, locale),
              end: s.payment.ibanEnd,
            }),
          }
        : undefined
    default:
      return undefined
  }
}

function Invoice({
  s,
  attestationYear,
  locale,
}: {
  s: StatementView
  attestationYear: number
  locale: Locale
}) {
  const received = s.invoice.receivedAt
  const refusal = s.status === 'issued' ? (s.refusal ?? null) : null
  return (
    <section className="iv-box" aria-labelledby="par-stmt-invoice">
      <div className="iv-box__head">
        <h2 id="par-stmt-invoice" className="iv-box__title">
          {say('partner.pay.invoice', locale)}
        </h2>
        {s.status === 'invoice_received' && (
          <Badge tone="info">{say('partner.pay.status.invoice_received', locale)}</Badge>
        )}
      </div>
      {s.invoice.issuer === 'onevest' && s.payment.vatRegime === null ? (
        <>
          {refusal && (
            <ul className="iv-list">
              <RefusedInvoice refusal={refusal} locale={locale} />
            </ul>
          )}
          <p className="iv-t-footnote iv-muted">{say('partner.pay.invoice.pending', locale)}</p>
        </>
      ) : (
        <ul className="iv-list">
          {refusal && <RefusedInvoice refusal={refusal} locale={locale} />}
          <InvoiceLine
            title={say('partner.pay.invoice.title', locale, { number: s.invoice.number })}
            href={invoiceHrefOf(s)}
            meta={
              received && s.invoice.receivedBy
                ? say('partner.pay.invoice.validated', locale, {
                    name: s.invoice.receivedBy,
                    date: day(received, locale),
                    time: clock(received, locale),
                  })
                : received
                  ? say('partner.pay.invoice.received', locale, {
                      date: day(received, locale),
                      time: clock(received, locale),
                    })
                  : say(
                      refusal ? 'partner.refused.invoice.ours.meta' : 'partner.pay.invoice.meta',
                      locale,
                      {
                        amount: money(s.amountWithTax, locale),
                        of: ofFirm(s.firm.name, locale),
                      },
                    )
            }
            locale={locale}
          />
        </ul>
      )}
      {refusal && s.payment.vatRegime !== null && (
        <p className="iv-t-footnote iv-muted par-stmt__next">
          {say('partner.refused.invoice.kept', locale)}
        </p>
      )}
      {s.status === 'invoice_received' && (
        <p className="iv-t-footnote iv-muted par-stmt__next">
          {say('partner.pay.invoice.next', locale)}
          {s.holdReasons.includes('attestation_missing') && (
            <> {say('partner.pay.invoice.next.attestation', locale, { year: attestationYear })}</>
          )}
        </p>
      )}
    </section>
  )
}

/** The firm's own invoice, refused, kept in sight with who deposited it (D2 v153, state 2). */
/** A stored file's address, served as an attachment and read by the viewer with `?voir`. */
const storedHref = (id: string) => `/telecharger/${encodeURIComponent(id)}`
/** The invoice 1vest drew up in the firm's name, made when asked. */
const oursHref = (s: StatementView) =>
  `/cabinet/remuneration/${encodeURIComponent(s.id)}/pdf?facture`
/** The statement's invoice: the firm's own once it deposited one, else 1vest's. */
const invoiceHrefOf = (s: StatementView) =>
  s.invoice.issuer === 'firm'
    ? s.invoice.documentId
      ? storedHref(s.invoice.documentId)
      : undefined
    : oursHref(s)
const refusedTitle = (refusal: Refusal, locale: Locale) =>
  refusal.number
    ? say('partner.refused.invoice.yours', locale, { number: refusal.number })
    : say('partner.refused.invoice.yours.nonumber', locale)

/** An invoice's row: its title opens it in the viewer when there is a file (D2 v213). */
function InvoiceLine({
  title,
  href,
  meta,
  status,
  locale,
}: {
  title: string
  href?: string
  meta: string
  status?: ReactNode
  locale: Locale
}) {
  return href ? (
    <DocumentLine
      href={href}
      title={title}
      type="PDF"
      meta={meta}
      status={status}
      locale={locale}
    />
  ) : (
    <DocumentRow title={title} type="PDF" meta={meta} status={status} locale={locale} />
  )
}

function RefusedInvoice({ refusal, locale }: { refusal: Refusal; locale: Locale }) {
  const refused = day(refusal.at, locale)
  return (
    <InvoiceLine
      title={refusedTitle(refusal, locale)}
      href={refusal.documentId ? storedHref(refusal.documentId) : undefined}
      meta={
        refusal.depositedAt && refusal.depositedBy
          ? say('partner.refused.invoice.yours.meta', locale, {
              name: refusal.depositedBy,
              date: day(refusal.depositedAt, locale),
              refused,
            })
          : say('partner.refused.invoice.yours.meta.nobody', locale, { refused })
      }
      status={<Badge tone="error">{say('partner.refused.invoice.yours.badge', locale)}</Badge>}
      locale={locale}
    />
  )
}

function Payment({ s, locale }: { s: StatementView; locale: Locale }) {
  const p = s.payment
  const none = say('partner.pay.payment.none', locale)
  const account = p.ibanEnd !== null && p.country !== null
  const missing = !account && p.vatRegime === null
  return (
    <section className="iv-box" aria-labelledby="par-stmt-payment">
      <div className="iv-box__head">
        <h2 id="par-stmt-payment" className="iv-box__title">
          {say('partner.pay.payment', locale)}
        </h2>
      </div>
      <KeyValue
        items={[
          {
            label: say('partner.pay.payment.account', locale),
            value:
              p.ibanEnd && p.country
                ? say('partner.pay.payment.account.value', locale, {
                    country: p.country,
                    end: p.ibanEnd,
                  })
                : none,
          },
          {
            label: say('partner.pay.payment.verified', locale),
            value: p.verifiedOn ? (
              say('partner.pay.payment.verified.value', locale, {
                date: day(p.verifiedOn, locale),
              })
            ) : account && p.refusedAt ? (
              <Badge tone="error">{say('partner.refused.account.badge', locale)}</Badge>
            ) : account ? (
              <Badge tone="warning">{say('partner.pay.payment.verified.todo', locale)}</Badge>
            ) : (
              none
            ),
          },
          {
            label: say('partner.pay.payment.vat', locale),
            value:
              p.vatRegime === 'franchise'
                ? say('partner.pay.payment.vat.franchise', locale)
                : p.vatRegime === 'standard'
                  ? say('partner.pay.payment.vat.standard', locale, {
                      rate: percent(s.vatBp / 100, locale, 2, false),
                    })
                  : none,
          },
        ]}
      />
      <p className="iv-t-footnote iv-muted par-stmt__next">
        {missing ? (
          say('partner.pay.payment.missing.note', locale)
        ) : account && !p.verifiedOn && p.refusedAt ? (
          <>
            {say('partner.refused.payment.note', locale, { date: day(p.refusedAt, locale) })}{' '}
            <NextLink className="iv-link" href="/cabinet">
              {say('partner.refused.account.other', locale)}
            </NextLink>
          </>
        ) : account && !p.verifiedOn ? (
          say('partner.pay.payment.unverified.note', locale)
        ) : (
          say('partner.pay.payment.note', locale)
        )}
      </p>
      {missing && (
        <div className="par-stmt__next">
          <ButtonLink as={NextLink} href="/cabinet" variant="secondary" size="sm">
            {say('partner.pay.payment.fill', locale)}
          </ButtonLink>
        </div>
      )}
    </section>
  )
}

/** « Calcul »: the formula, the NAV a value base took, the lines counted for fewer days. */
function Calculation({ s, locale }: { s: StatementView; locale: Locale }) {
  const navs = s.groups.filter((g) => g.navValue && g.navDate && g.base === 'nav_share')
  // The clients who came with a change of firm during the period, by day.
  const since = new Map<string, { names: string[]; days: number }>()
  for (const g of s.groups)
    for (const l of g.lines) {
      if (!l.since) continue
      const entry = since.get(l.since) ?? { names: [], days: l.days }
      if (!entry.names.includes(l.name)) entry.names.push(l.name)
      since.set(l.since, entry)
    }
  const sentences = [
    say('partner.pay.calc.formula', locale),
    ...navs.map((g) =>
      say('partner.pay.calc.nav', locale, {
        fund: g.fundShortName,
        nav: money(Math.round(Number(g.navValue) * 100), locale),
        date: day(g.navDate as string, locale),
      }),
    ),
    say('partner.pay.calc.rates', locale),
    ...[...since.entries()].map(([date, e]) =>
      say(
        e.names.length === 1 ? 'partner.pay.calc.since.one' : 'partner.pay.calc.since.many',
        locale,
        {
          names: joinNames(e.names, locale),
          date: day(date, locale),
          days: e.days,
        },
      ),
    ),
  ]
  return (
    <section className="iv-box" aria-labelledby="par-stmt-calc">
      <div className="iv-box__head">
        <h2 id="par-stmt-calc" className="iv-box__title">
          {say('partner.pay.calc', locale)}
        </h2>
      </div>
      <p className="iv-t-footnote iv-muted">{sentences.join(' ')}</p>
    </section>
  )
}

/** « Antoine Mercadier et Corentin Mercadier ». */
function joinNames(names: string[], locale: Locale) {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')}${say('partner.pay.and', locale)}${names.at(-1)}`
}

import type { MessageKey } from '@1vest/i18n'
import { AgendaSent, AgendaWindow } from '@1vest/portal/agenda'
import { agendaPlace } from '@1vest/portal/agenda/server'
import { PageCrumb, PageHead } from '@1vest/portal/client'
import {
  DemoTag,
  DocumentRow,
  groupIban,
  KeyValue,
  List,
  OwnerBadge,
  PageColumns,
  PaymentCard,
  PaymentStatus,
  StatusBanner,
  StatusTimeline,
  type TimelineStep,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { CalendarContact } from '@/components/calendar-contact'
import { Term } from '@/components/lexicon'
import { AGENDA } from '@/lib/agenda'
import {
  agendaPage,
  type CalendarEvent,
  COMMITMENTS_CALENDAR,
  calendarEvent,
  lateBy,
  maskedIban,
  statusOf,
  todayOf,
} from '@/lib/calendar'
import { api, holderId } from '@/lib/core'
import { longDay } from '@/lib/dealing'
import { isDemoIban } from '@/lib/demo-iban'
import { parisDay } from '@/lib/drafts'
import { formOf, navText, unitsText } from '@/lib/positions'
import { sayer, type Texts } from '@/lib/text'

/**
 * INV-25 « Détail d'une échéance » (D1 v236 `Echeance`, `EcheanceRecue`, `EcheanceAnnoncee`,
 * `EcheanceAppel`; v239 `EcheanceAnnulee`, `EcheanceAppelRetard`, `EcheanceAppelPaye`, answer to #456;
 * v240 `EcheanceAppelAnnonce`, answer to #465), from a line of INV-27 or the home's
 * « Prochaines échéances »: what 1vest announced, for one holder (`core`'s `GET calendar/{id}`;
 * `titulaire` when her team reads several entities). A distribution: its payment, how its amount
 * is computed, the notice, her position. A call: the transfer to make from the entity's account,
 * how it is computed on the commitment, the notice and its tracking. Nothing is estimated: an
 * amount not fixed is « Montant à confirmer ». A cancelled event says so in the error style, with
 * its reason (`EcheanceAnnulee`); a call to pay past its day, late by so many days. Under Portefeuille, or under Engagements for an LP team (`base`).
 */
export async function EventScreen({
  id,
  holderParam,
  base,
}: {
  id: string
  holderParam: string | undefined
  base: string
}) {
  const x = await sayer()
  const event = await calendarEvent(id, holderParam)
  if (!event || event.kind === 'assembly') notFound()
  const holder = event.holder.id
  const own = await holderId()

  const [positions, file, owner, operations, fund] = await Promise.all([
    event.kind === 'distribution' ? api.positions(holder) : null,
    event.kind === 'distribution' ? api.file(holder) : null,
    own ? api.holder(own) : null,
    event.kind === 'distribution'
      ? api.operations(holder, { fund: event.fund.id, type: 'distribution' })
      : null,
    // Its form as the fund page writes it: « FCPR · ELTIF » for an FCPR approved as one (D1 v254).
    event.kind === 'distribution' ? api.fund(event.fund.id).catch(() => null) : null,
  ])
  const position = positions?.positions.find((p) => p.fund.id === event.fund.id) ?? null

  const today = todayOf()
  const late = lateBy(event.status, event.dueDate, today)
  const title = titleOf(event, x, late)
  const status = position?.fund.status
  const form = formOf(
    position
      ? {
          legalForm: event.fund.legalForm ?? '',
          fundType: position.fund.fundType,
          isEltif: fund?.isEltif ?? false,
        }
      : null,
    x,
  )
  const fundLine =
    event.kind === 'capital_call'
      ? x.say('inv.ev.fund.holder', { fund: event.fund.name, holder: event.holder.name })
      : form && (status === 'pre_liquidation' || status === 'liquidation')
        ? x.say('inv.ev.fund', {
            fund: event.fund.name,
            form,
            status: x.say(`inv.ev.fund.status.${status}` as MessageKey),
          })
        : form
          ? x.say('inv.ev.fund.form', { fund: event.fund.name, form })
          : event.fund.name

  const known = event.amount !== null
  const cancelled = event.status === 'cancelled'
  const amount = known
    ? x.money(event.amount ?? 0, event.currency)
    : x.say(cancelled ? 'inv.ev.amount.none' : 'ui.event.tbc')
  const payment = event.payments[0]
  // Its copy once confirmed; before, the sentence of `EcheanceAnnoncee`; cancelled, why there is
  // none (`EcheanceAnnulee`). A confirmed event whose notice is not filed for her says nothing it
  // cannot keep.
  const noticeNone = cancelled
    ? `inv.ev.notice.none.${event.kind}.cancelled${event.confirmedAt ? '.confirmed' : ''}`
    : `inv.ev.notice.none.${event.kind}`
  const notice = (event.notice || event.status === 'announced' || cancelled) && (
    <section className="inv-stack" aria-labelledby="h-ev-notice">
      <h2 className="iv-t-headline" id="h-ev-notice">
        {x.say('inv.ev.notice')}
      </h2>
      {event.notice ? (
        <div className="iv-box">
          <List className="iv-flat">
            <DocumentRow
              title={event.notice.title}
              type="PDF"
              meta={x.say('inv.ev.notice.meta', {
                fund:
                  event.kind === 'capital_call'
                    ? x.say('inv.ev.fund.holder', {
                        fund: event.fund.name,
                        holder: event.holder.name,
                      })
                    : event.fund.name,
              })}
              href={`/documents/${event.notice.documentId}`}
              linkAs={NextLink}
              locale={x.l}
            />
          </List>
        </div>
      ) : (
        <p className="iv-box iv-t-subhead iv-muted inv-flush">{x.say(noticeNone as MessageKey)}</p>
      )}
    </section>
  )

  // « Ajouter à mon agenda » while the payment is ahead (D1 `Echeance`, `EcheanceAppel`): the
  // same window as INV-27's, every entity followed for an LP team (`CalendrierAgendaInstit`).
  const ahead =
    event.kind === 'distribution'
      ? event.status === 'to_receive'
      : event.status === 'to_pay' && late === 0
  const place = ahead ? await agendaPlace('investor') : null
  const agenda = place && (
    <>
      <AgendaWindow
        audience="investor"
        base={place.base}
        device={place.device}
        group={!own}
        size="sm"
        actions={AGENDA}
        page={agendaPage(base, id)}
        locale={x.l}
      />
      {event.kind === 'distribution' && (
        <span className="iv-t-footnote iv-muted inv-ev__agenda">{x.say('agenda.event.note')}</span>
      )}
    </>
  )

  const main =
    event.kind === 'distribution'
      ? distributionMain(event, x, { amount, known, file, notice, payment, agenda })
      : callMain(event, x, { amount, known, notice, payment, late, today, agenda })

  const contact = <CalendarContact owner={owner} x={x} />

  // The reports' latest cumul: a distribution a fund event paid is a payment, not a report.
  const latest =
    operations?.items.find((o) => !o.dated && o.cumulative?.perUnit)?.cumulative ?? null
  const side =
    event.kind === 'distribution' ? (
      <div className="inv-stack inv-gap24">
        {position && (
          <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-ev-pos">
            <h2 className="iv-t-headline" id="h-ev-pos">
              {x.say('inv.ev.pos')}
            </h2>
            <KeyValue
              stacked
              items={[
                {
                  label: x.say('inv.ev.pos.units'),
                  value: unitsText(
                    position.unitsScaled / 10 ** position.shareClass.unitDecimals,
                    x,
                  ),
                },
                ...(position.nav
                  ? [
                      {
                        label: (
                          <Term slug="valeur-liquidative" locale={x.l}>
                            {x.say('inv.ev.pos.nav')}
                          </Term>
                        ),
                        value: (
                          <>
                            {navText(position.nav, position.currency, x)}
                            <span className="iv-mark">
                              {x.say('inv.ev.pos.nav.at', { date: x.day(position.nav.date) })}
                            </span>
                          </>
                        ),
                      },
                    ]
                  : []),
                {
                  label: x.say('inv.ev.pos.value'),
                  value: x.money(position.value, position.currency),
                },
                ...(position.distributed > 0
                  ? [
                      {
                        label: x.say('inv.ev.pos.distributed'),
                        value: (
                          <>
                            {x.money(position.distributed, position.currency)}
                            {latest?.perUnit && (
                              <span className="iv-mark">
                                {x.say('inv.ev.pos.distributed.per', {
                                  // `core` gives it in euros, as a decimal string.
                                  amount: x.money(
                                    Math.round(Number(latest.perUnit) * 100),
                                    position.currency,
                                  ),
                                  date: x.day(latest.asOf),
                                })}
                              </span>
                            )}
                          </>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            <p className="inv-flush">
              <NextLink
                className="iv-link iv-t-subhead"
                href={
                  // An LP team has no « Portefeuille » position page: its line is the entity's
                  // commitment in the fund, under « Engagements » (it was a 404).
                  base === COMMITMENTS_CALENDAR
                    ? `/engagements/${holder}/${event.fund.id}`
                    : `/portefeuille/${position.id}`
                }
              >
                {x.say('inv.ev.pos.go')}
              </NextLink>
            </p>
          </section>
        )}
        {contact}
      </div>
    ) : (
      <div className="inv-stack inv-gap24">
        {event.status === 'to_pay' || event.status === 'paid' || event.status === 'announced' ? (
          <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-ev-track">
            <h2 className="iv-t-headline" id="h-ev-track">
              {x.say('inv.ev.track')}
            </h2>
            <StatusTimeline flat steps={trackOf(event, x, late)} locale={x.l} />
          </section>
        ) : null}
        {contact}
      </div>
    )

  const team = base === COMMITMENTS_CALENDAR
  const crumbs = team
    ? [{ label: x.say('inv.ev.crumb.commitments'), href: '/engagements' }]
    : [{ label: x.say('inv.ev.crumb.portfolio'), href: '/portefeuille' }]
  const back = base
  return (
    <div className="inv-page inv-ev">
      <PageHead title={title} back={{ href: back, label: x.say('inv.ev.crumb.calendar') }} />
      {agenda && <AgendaSent audience="investor" locale={x.l} />}
      <PageCrumb
        items={[...crumbs, { label: x.say('inv.ev.crumb.calendar'), href: back }]}
        current={title}
      />
      <p className="inv-ev__fund">
        <span className="iv-t-subhead iv-muted">{fundLine}</span>
        {event.example && <DemoTag locale={x.l} />}
      </p>
      <PageColumns
        sideWidth="320px"
        stay
        main={
          <div className="inv-stack inv-gap24">
            {main}
            {event.kind === 'distribution' &&
              (event.status === 'to_receive' || event.status === 'received') && (
                <p className="iv-t-subhead inv-flush">
                  <NextLink className="iv-link" href="/souscrire">
                    {x.say('inv.cal.funds')}
                  </NextLink>
                </p>
              )}
          </div>
        }
        side={side}
      />
      <p className="iv-t-caption iv-muted">
        {x.say('inv.risk')} {x.say('ui.line.r2')}
      </p>
    </div>
  )
}

/**
 * « Distribution du 04/12/2026 », « Distribution annoncée », « Appel de fonds à payer avant le … »,
 * « Appel de fonds en retard, tranche 4 », « Appel de fonds payé, tranche 3 » (D1 v239).
 */
function titleOf(event: CalendarEvent, x: Texts, late: number) {
  const date = x.day(event.dueDate)
  if (event.status === 'cancelled')
    return x.say(
      event.kind === 'distribution'
        ? 'inv.ev.title.distribution.cancelled'
        : 'inv.ev.title.capital_call.cancelled',
    )
  if (event.kind === 'distribution')
    return event.status === 'announced'
      ? x.say('inv.ev.title.distribution.announced')
      : x.say('inv.ev.title.distribution', { date })
  const n = event.tranche
  if (event.status === 'announced')
    return n
      ? x.say('inv.ev.title.capital_call.announced.tranche', { n })
      : x.say('inv.ev.title.capital_call.announced')
  if (event.status === 'to_pay' && late > 0)
    return n
      ? x.say('inv.ev.title.capital_call.late.tranche', { n })
      : x.say('inv.ev.title.capital_call.late')
  if (event.status === 'to_pay') return x.say('inv.ev.title.capital_call', { date })
  return n
    ? x.say('inv.ev.title.capital_call.paid.tranche', { n })
    : x.say('inv.ev.title.capital_call.paid')
}

type Shared = {
  amount: string
  known: boolean
  notice: ReactNode
  payment: CalendarEvent['payments'][number] | undefined
  /** « Ajouter à mon agenda », in the payment card's actions. */
  agenda: ReactNode
}

function stateOf(event: CalendarEvent, x: Texts, payment: Shared['payment'], late = 0, today = '') {
  if (event.status === 'cancelled')
    return (
      <PaymentStatus
        state="error"
        icon="cancel"
        title={
          event.cancelledAt
            ? x.say(`inv.ev.state.cancelled.on.${event.kind}` as MessageKey, {
                date: x.day(event.cancelledAt),
              })
            : x.say('inv.ev.state.cancelled')
        }
      >
        {x.say(`inv.ev.state.cancelled.${event.kind}` as MessageKey, {
          date: x.day(event.announcedOn),
        })}{' '}
        {event.cancelReason &&
          `${x.say('inv.ev.state.cancelled.reason', { reason: event.cancelReason })} `}
        {x.say(`inv.ev.state.cancelled.${event.kind}.end` as MessageKey)}
      </PaymentStatus>
    )
  if (event.status === 'announced')
    return (
      <PaymentStatus
        state="expected"
        title={x.say(
          event.kind === 'capital_call' ? 'inv.ev.status.announced.call' : 'inv.ev.state.announced',
        )}
      >
        {x.say(
          event.kind === 'capital_call'
            ? 'inv.ev.state.announced.call'
            : 'inv.ev.state.announced.body',
          { date: x.day(event.announcedOn) },
        )}
      </PaymentStatus>
    )
  if (event.status === 'to_receive')
    return (
      <PaymentStatus
        state="expected"
        title={x.say('inv.ev.state.to_receive', { date: x.day(event.dueDate) })}
      >
        {x.say('inv.ev.state.to_receive.body')}
      </PaymentStatus>
    )
  if (event.status === 'received')
    return (
      <PaymentStatus
        state="received"
        title={x.say('inv.ev.state.received', {
          date: x.day(payment?.sentAt ?? event.dueDate),
        })}
      >
        {x.say('inv.ev.state.received.body')}{' '}
        <NextLink className="iv-link" href="/portefeuille/operations">
          {x.say('inv.ev.state.received.link')}
        </NextLink>
      </PaymentStatus>
    )
  if (event.status === 'to_pay' && late > 0)
    return (
      <PaymentStatus
        state="error"
        title={
          late === 1
            ? x.say('inv.ev.call.state.late.one')
            : x.say('inv.ev.call.state.late', { days: late })
        }
      >
        {x.say('inv.ev.call.state.late.body', { date: x.day(today) })}
      </PaymentStatus>
    )
  if (event.status === 'to_pay')
    return (
      <PaymentStatus state="expected" title={x.say('inv.ev.call.state.to_pay')}>
        {x.say('inv.ev.call.state.to_pay.body')}
      </PaymentStatus>
    )
  return (
    <PaymentStatus
      state="matched"
      title={x.say('inv.ev.call.state.paid', {
        date: x.day(payment?.receivedAt ?? event.dueDate),
      })}
    >
      {x.say('inv.ev.call.state.paid.from', { name: event.holder.name })}{' '}
      <NextLink className="iv-link iv-nowrap" href="/portefeuille/operations">
        {x.say('inv.ev.state.received.link')}
      </NextLink>
    </PaymentStatus>
  )
}

/** D1 `Echeance`, `EcheanceRecue`, `EcheanceAnnoncee`. */
function distributionMain(
  event: CalendarEvent,
  x: Texts,
  {
    amount,
    known,
    file,
    notice,
    payment,
    agenda,
  }: Shared & { file: Awaited<ReturnType<typeof api.file>> | null },
) {
  const bank = file?.blocks.find((b) => b.kind === 'bank_details')?.data
  const iban = typeof bank?.iban === 'string' ? bank.iban : null
  const accountHolder =
    typeof bank?.accountHolder === 'string' && bank.accountHolder
      ? bank.accountHolder
      : event.holder.name
  const lines = event.lines.filter((l) => l.unitsScaled !== null)
  const perUnit = event.perUnit
    ? x.money(Math.round(Number(event.perUnit) * 100), event.currency)
    : ''
  const classes = new Set(lines.map((l) => l.shareClass?.id)).size
  // Received ahead of its day: paid that day, as her calendar line and her operation date it.
  const sent = event.status === 'received' && payment?.sentAt ? parisDay(payment.sentAt) : null
  const paidDay = sent && sent < event.dueDate ? sent : event.dueDate
  return (
    <>
      <PaymentCard
        id="h-ev-pay"
        level={2}
        title={x.say('inv.ev.pay.distribution')}
        status={statusOf(event.status, x)}
        amount={amount}
        wide
        rows={[
          ...(iban
            ? [
                {
                  label: x.say('inv.ev.account'),
                  value: isDemoIban(iban)
                    ? x.say('inv.ev.account.iban', { iban: maskedIban(iban) })
                    : maskedIban(iban),
                  note: x.say('inv.ev.account.owner', { name: accountHolder }),
                },
              ]
            : []),
          {
            label: x.say(
              event.status === 'cancelled' ? 'inv.ev.date.payment.planned' : 'inv.ev.date.payment',
            ),
            value: longDay(paidDay, x),
          },
          ...(!known && event.status === 'announced'
            ? [{ label: x.say('inv.ev.calc.on'), value: x.say('inv.ev.calc.on.pending') }]
            : []),
        ]}
        state={stateOf(event, x, payment)}
        actions={agenda || undefined}
        locale={x.l}
      />
      {known && lines.length > 0 && (
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-ev-calc">
          <h2 className="iv-t-headline" id="h-ev-calc">
            {x.say('inv.ev.calc')}
          </h2>
          <KeyValue
            className="inv-ev__calc"
            items={[
              ...lines.map((l, n) => ({
                key: `${l.shareClass?.id ?? n}-${l.origin ?? ''}`,
                label:
                  classes > 1 && l.shareClass
                    ? x.say('inv.ev.calc.units.class', { code: l.shareClass.code })
                    : x.say('inv.ev.calc.units'),
                value: unitsText((l.unitsScaled ?? 0) / 10 ** (l.shareClass?.unitDecimals ?? 0), x),
              })),
              ...(perUnit ? [{ label: x.say('inv.ev.calc.per_unit'), value: perUnit }] : []),
              {
                label: <b>{x.say('inv.ev.calc.total')}</b>,
                value: <b>{amount}</b>,
              },
            ]}
          />
          {event.status === 'to_receive' && (
            <p className="iv-t-footnote iv-muted inv-flush">{x.say('inv.ev.calc.note')}</p>
          )}
        </section>
      )}
      {notice}
    </>
  )
}

/**
 * D1 `EcheanceAppel`: the transfer to make from the entity's account; v239 `EcheanceAppelRetard`
 * (past its day: the error badge, how many days, the account's banner as a warning) and
 * `EcheanceAppelPaye` (the amounts called before and with it).
 */
function callMain(
  event: CalendarEvent,
  x: Texts,
  { amount, known, notice, payment, late, today, agenda }: Shared & { late: number; today: string },
) {
  const c = event.commitment
  const pct = (v: number) =>
    c && c.committed > 0 ? x.rate(Math.round((v * 10000) / c.committed)) : ''
  const due = event.status === 'to_pay'
  const paid = event.status === 'paid'
  return (
    <>
      {/* One transfer per commitment (a holder may commit twice in a fund), each with its own
          amount and reference: never the total on one reference. */}
      {(event.payments.length > 0 ? event.payments : [undefined]).map((p, n, all) => (
        <PaymentCard
          key={p?.id ?? 'none'}
          id={n === 0 ? 'h-ev-pay' : `h-ev-pay-${n}`}
          level={2}
          title={x.say('inv.ev.pay.capital_call')}
          status={
            due && late > 0
              ? { tone: 'error', label: x.say('inv.cal.status.late') }
              : due
                ? {
                    tone: 'warning',
                    label: x.say('inv.ev.track.due', { date: x.day(event.dueDate) }),
                  }
                : event.status === 'announced'
                  ? { tone: 'neutral', label: x.say('inv.ev.status.announced.call') }
                  : statusOf(event.status, x)
          }
          amount={all.length > 1 && p ? x.money(p.expectedAmount, event.currency) : amount}
          wide
          rows={[
            { label: x.say('inv.ev.call.beneficiary'), value: event.fund.name },
            ...(p?.dedicatedIban
              ? [
                  {
                    label: x.say('inv.ev.call.iban'),
                    value: groupIban(p.dedicatedIban),
                    copyLabel: x.say('inv.pay.iban.copy'),
                    copyValue: p.dedicatedIban.replace(/\s+/g, ''),
                  },
                ]
              : []),
            ...(p?.bic ? [{ label: x.say('inv.ev.call.bic'), value: p.bic }] : []),
            ...(p
              ? [
                  {
                    label: x.say('inv.ev.call.reference'),
                    value: p.reference,
                    copyLabel: x.say('inv.pay.reference.copy'),
                  },
                ]
              : []),
            {
              label: x.say('inv.ev.call.due'),
              value: longDay(event.dueDate, x),
              note:
                late === 1
                  ? x.say('inv.ev.call.due.late.one')
                  : late > 1
                    ? x.say('inv.ev.call.due.late', { days: late })
                    : undefined,
            },
          ]}
          state={stateOf(event, x, p ?? payment, late, today)}
          // Once, on the first transfer's card.
          actions={(n === 0 && agenda) || undefined}
          locale={x.l}
        />
      ))}
      {due && (
        <StatusBanner
          tone={late > 0 ? 'warning' : 'info'}
          icon="bank"
          wide
          title={x.say('inv.ev.call.from', { name: event.holder.name })}
          locale={x.l}
        >
          {x.say('inv.ev.call.from.body')}
        </StatusBanner>
      )}
      {known && c && (
        <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-ev-calc">
          <h2 className="iv-t-headline" id="h-ev-calc">
            {x.say('inv.ev.calc')}
          </h2>
          <KeyValue
            className="inv-ev__calc"
            items={[
              {
                label: x.say('inv.ev.call.commitment', { name: event.holder.name }),
                value: x.money(c.committed, event.currency),
              },
              ...(event.commitmentShareBp !== null
                ? [{ label: x.say('inv.ev.call.share'), value: x.rate(event.commitmentShareBp) }]
                : []),
              { label: <b>{x.say('inv.ev.call.called')}</b>, value: <b>{amount}</b> },
            ]}
          />
          <KeyValue
            className="inv-ev__calc"
            items={[
              {
                label: x.say(paid ? 'inv.ev.call.before.paid' : 'inv.ev.call.before'),
                value: x.say('inv.ev.call.pct', {
                  amount: x.money(c.calledBefore, event.currency),
                  pct: pct(c.calledBefore),
                }),
              },
              {
                label: x.say(paid ? 'inv.ev.call.after.paid' : 'inv.ev.call.after'),
                value: x.say('inv.ev.call.pct', {
                  amount: x.money(c.calledWith, event.currency),
                  pct: pct(c.calledWith),
                }),
              },
              {
                label: x.say(paid ? 'inv.ev.call.rest.paid' : 'inv.ev.call.rest'),
                value: x.money(Math.max(0, c.committed - c.calledWith), event.currency),
              },
            ]}
          />
        </section>
      )}
      {notice}
    </>
  )
}

/**
 * « Le suivi de ce règlement » (D1 `EcheanceAppel`): to pay, transfer received, paid; late since
 * the day after its due date (v239 `EcheanceAppelRetard`); once paid, each step with its date,
 * from the notice (`EcheanceAppelPaye`).
 */
function trackOf(event: CalendarEvent, x: Texts, late = 0): TimelineStep[] {
  const due = x.day(event.dueDate)
  // Announced, its amount not fixed (D1 v240 `EcheanceAppelAnnonce`): four steps, the notice next.
  if (event.status === 'announced')
    return [
      // The frame's second lines of these two steps are not in the repository yet (#465).
      { label: x.say('inv.ev.track.announced'), state: 'done' },
      { label: x.say('inv.ev.track.notice'), state: 'current' },
      {
        label: x.say('inv.ev.track.received'),
        meta: x.say('inv.ev.track.received.meta'),
        state: 'todo',
      },
      { label: x.say('inv.ev.track.paid'), meta: x.say('inv.ev.track.paid.meta'), state: 'todo' },
    ]
  if (event.status === 'paid') {
    const on = x.day(event.payments.find((p) => p.receivedAt)?.receivedAt ?? event.dueDate)
    return [
      {
        label: x.say('inv.ev.track.called'),
        // « Avis du … » only with the notice the page shows.
        meta: event.notice?.publishedAt
          ? x.say('inv.ev.track.called.meta', { date: x.day(event.notice.publishedAt) })
          : undefined,
        state: 'done',
      },
      {
        label: x.say('inv.ev.track.received'),
        meta: x.say('inv.ev.track.received.done', { date: on }),
        state: 'done',
      },
      {
        label: x.say('inv.ev.track.paid'),
        meta: x.say('inv.ev.track.paid.done', { date: on }),
        state: 'done',
      },
    ]
  }
  const received =
    event.payments.length > 0 &&
    event.payments.every((p) => ['received', 'to_check', 'matched'].includes(p.status))
  const after = new Date(`${event.dueDate.slice(0, 10)}T12:00:00Z`)
  after.setUTCDate(after.getUTCDate() + 1)
  return [
    {
      label:
        late > 0 && !received
          ? x.say('inv.ev.track.late', { date: x.day(after.toISOString()) })
          : x.say('inv.ev.track.due', { date: due }),
      meta:
        late > 0 && !received
          ? x.say('inv.ev.track.late.meta', { date: due })
          : x.say('inv.ev.track.due.meta'),
      state: received ? 'done' : 'current',
      extra: received ? undefined : <OwnerBadge owner="me" locale={x.l} />,
    },
    {
      label: x.say('inv.ev.track.received'),
      meta: x.say('inv.ev.track.received.meta'),
      state: received ? 'current' : 'todo',
    },
    {
      label: x.say('inv.ev.track.paid'),
      meta: x.say('inv.ev.track.paid.meta'),
      state: 'todo',
    },
  ]
}

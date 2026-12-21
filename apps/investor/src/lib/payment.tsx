import { type BadgeTone, groupIban, type PaymentCard, PaymentStatus } from '@1vest/ui'
import type { ComponentProps } from 'react'
import { TermIn } from '@/components/lexicon'
import { mandateSignedWith } from './biometric'
import type { Fund, Payment, Subscription } from './core'
import { longDay } from './dealing'
import { totalOf } from './orders'
import type { Texts } from './text'

type CardProps = Omit<ComponentProps<typeof PaymentCard>, 'locale' | 'id'>

/** The fund as the beneficiary of a transfer: « FCPR 1vest Capital Europe 3 ». */
export const beneficiaryOf = (fund: Pick<Fund, 'legalForm' | 'name'> | null) =>
  fund ? [fund.legalForm.split(' ')[0], fund.name].filter(Boolean).join(' ') : ''

/** The payment the client acts on: the incoming one still expected, else the latest incoming. */
export function currentPayment(payments: Payment[]): Payment | null {
  const incoming = payments.filter((p) => p.direction !== 'outgoing' && p.status !== 'cancelled')
  return incoming.find((p) => p.status === 'expected') ?? incoming.at(-1) ?? null
}

const BADGE: Record<string, { tone: BadgeTone; key: string }> = {
  expected: { tone: 'warning', key: 'inv.pay.state.expected' },
  received: { tone: 'info', key: 'inv.pay.state.received' },
  matched: { tone: 'success', key: 'inv.pay.state.matched' },
  to_check: { tone: 'warning', key: 'inv.pay.state.to_check' },
  returned: { tone: 'error', key: 'inv.pay.state.returned' },
  refunded: { tone: 'neutral', key: 'inv.pay.state.refunded' },
}

const badgeOf = (status: string, x: Texts, debit = false) => {
  const b = BADGE[status] ?? BADGE.expected
  return {
    tone: debit && status === 'expected' ? ('info' as const) : (b?.tone ?? 'warning'),
    label: x.say((b?.key ?? 'inv.pay.state.expected') as Parameters<Texts['say']>[0]),
  }
}

/**
 * The PaymentCard of an order (D1 `Reglement`, `ReglementPrelevement`, `ReglementPartiel`,
 * `SuiviReglement`): the transfer to the order's own IBAN with its reference, or the direct
 * debit with its mandate and its dates, and the payments received. Only what `core` serves is
 * shown: the BIC, the cut-off date and the bank details as a file are not served yet.
 */
export function payCardOf(
  sub: Subscription,
  payments: Payment[],
  fund: Fund | null,
  holderName: string,
  x: Texts,
  /** The cut-off's « date de prise en compte » marked: on `Reglement`, not on `Suivi`, whose step
   * marks it already (once per screen, D1 v141). */
  markTerm = false,
  /** The order's timeline: the mandate's line says how it was signed (`ReglementMandatSigne`). */
  timeline: Parameters<typeof mandateSignedWith>[0] = [],
): CardProps | null {
  const pay = currentPayment(payments)
  if (!pay) return null
  const cutoff = sub.dealing
    ? x.say('inv.pay.cutoff.value', {
        date: longDay(sub.dealing.cutOff, x),
        dealing: longDay(sub.dealing.dealingDate, x, false),
      })
    : ''
  const { total } = totalOf(sub)
  const debit = pay.method === 'direct_debit'
  const money = (cents: number) => x.money(cents, sub.currency)
  const received = payments.filter(
    (p) => p.direction !== 'outgoing' && (p.status === 'matched' || p.status === 'received'),
  )
  const remainder = sub.funds?.remainder ?? 0
  const partial = !debit && received.length > 0 && remainder > 0
  const mandate = sub.paymentMethod.mandate
  const how = mandate ? mandateSignedWith(timeline, mandate.reference) : null
  const signedNote =
    mandate && how
      ? x.say(
          how === 'code'
            ? 'inv.faceid.mandate.signed.code'
            : how === 'android'
              ? 'inv.faceid.mandate.signed.face.android'
              : 'inv.faceid.mandate.signed.face',
          { date: x.day(mandate.signedAt), time: x.hour(mandate.signedAt) },
        )
      : undefined

  const rows: CardProps['rows'] = debit
    ? [
        ...(pay.mandate
          ? [
              {
                label: x.say('inv.pay.mandate'),
                value: x.say('inv.pay.fictitious', { value: pay.mandate.reference }),
                note: signedNote,
              },
            ]
          : []),
        ...(mandate
          ? [
              {
                label: x.say('inv.pay.account'),
                value: x.say('inv.pay.fictitious', {
                  // Only its last four digits are known here: no country or check digits made up.
                  value: `•••• •••• •••• •••• •••• ${mandate.ibanLast4}`,
                }),
                note: x.say('inv.pay.account.holder', {
                  name: mandate.accountHolder || holderName,
                }),
              },
            ]
          : []),
        ...(pay.plannedOn
          ? [{ label: x.say('inv.pay.planned'), value: longDay(pay.plannedOn, x) }]
          : []),
        ...(pay.clearsOn
          ? [
              {
                label: x.say('inv.pay.clears'),
                value: x.say('inv.pay.clears.value', { date: longDay(pay.clearsOn, x, false) }),
                note: sub.dealing
                  ? x.say('inv.pay.clears.for', {
                      dealing: longDay(sub.dealing.dealingDate, x, false),
                    })
                  : undefined,
              },
            ]
          : []),
      ]
    : [
        { label: x.say('inv.pay.beneficiary'), value: beneficiaryOf(fund) },
        ...(pay.dedicatedIban
          ? [
              {
                label: x.say('inv.pay.iban'),
                value: groupIban(pay.dedicatedIban),
                copyLabel: x.say('inv.pay.iban.copy'),
                copyValue: pay.dedicatedIban,
                note: x.say('inv.pay.iban.own'),
              },
            ]
          : []),
        ...(pay.bic ? [{ label: x.say('inv.pay.bic'), value: pay.bic }] : []),
        {
          label: x.say(partial ? 'inv.pay.reference.rest' : 'inv.pay.reference'),
          value: pay.reference,
          copyLabel: x.say('inv.pay.reference.copy'),
        },
        ...(sub.dealing && pay.status === 'expected'
          ? [
              {
                label: x.say('inv.pay.cutoff'),
                // « …pour la date de prise en compte du … », the term marked (D1 v141 `Reglement`).
                value: markTerm ? (
                  <TermIn slug="date-de-prise-en-compte" text={cutoff} locale={x.l} />
                ) : (
                  cutoff
                ),
              },
            ]
          : []),
      ]

  const state = (() => {
    if (debit) return undefined
    if (pay.status === 'expected')
      return partial ? (
        <PaymentStatus state="expected" title={x.say('inv.pay.rest.title')}>
          {x.say('inv.pay.rest.text', { amount: money(remainder) })}
        </PaymentStatus>
      ) : (
        <PaymentStatus state="expected" title={x.say('inv.pay.state.expected')}>
          {x.say('inv.pay.expected.text')}
        </PaymentStatus>
      )
    if (pay.status === 'to_check')
      return (
        <PaymentStatus state="check" title={x.say('inv.pay.state.to_check')}>
          {x.say('inv.pay.check.text')}
        </PaymentStatus>
      )
    if (pay.status === 'received' || pay.status === 'matched')
      return (
        <PaymentStatus state={pay.status} title={x.say(`inv.pay.state.${pay.status}`)}>
          {x.say(pay.status === 'matched' ? 'inv.pay.matched.text' : 'inv.pay.received.text')}
        </PaymentStatus>
      )
    return undefined
  })()

  const steps: CardProps['steps'] = debit
    ? [
        {
          label: pay.plannedOn
            ? x.say('inv.pay.step.planned', { date: x.day(pay.plannedOn) })
            : x.say('inv.pay.step.planned.later'),
          detail: x.say('inv.pay.step.planned.detail'),
          state: pay.status === 'expected' ? 'current' : 'done',
        },
        {
          label: x.say('inv.pay.step.debited'),
          detail: x.say('inv.pay.step.debited.detail'),
          state: pay.status === 'received' ? 'current' : pay.status === 'matched' ? 'done' : 'todo',
        },
        {
          label: x.say('inv.pay.state.received'),
          detail: pay.clearsOn
            ? x.say('inv.pay.step.received.detail', { date: x.day(pay.clearsOn) })
            : undefined,
          state: pay.status === 'matched' ? 'done' : 'todo',
        },
      ]
    : undefined

  return {
    title: x.say(debit ? 'inv.pay.title.debit' : 'inv.pay.title.transfer'),
    status: badgeOf(pay.status, x, debit),
    label: partial ? 'remaining' : undefined,
    amount: money(partial ? remainder : pay.expectedAmount || total),
    note: partial
      ? x.say('inv.pay.partial.note', {
          total: money(total),
          received: money(received.reduce((s, p) => s + (p.receivedAmount ?? 0), 0)),
        })
      : undefined,
    rows,
    payments:
      received.length > 0
        ? received.map((p) => ({
            key: p.id,
            label: x.say(
              p.method === 'direct_debit' ? 'inv.pay.debited.on' : 'inv.pay.received.on',
              {
                date: x.day(p.receivedAt ?? p.matchedAt ?? p.createdAt ?? ''),
              },
            ),
            detail: x.say('inv.pay.reference.line', { reference: p.reference }),
            amount: money(p.receivedAmount ?? p.expectedAmount),
            status: badgeOf(p.status, x),
          }))
        : undefined,
    state,
    steps,
  }
}

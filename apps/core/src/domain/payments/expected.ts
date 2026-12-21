import type * as t from '../db/schema'
import { addBusinessDays, parisDay } from './calendar'

type Subscription = typeof t.subscription.$inferSelect

export type PaymentMethod = 'transfer' | 'direct_debit'

/**
 * The creditor identifier on a mandate of the demonstration. Visibly fictitious (AGENTS.md,
 * rule 9): the shape of a French one, with the check digits 00 that none can have.
 */
export const CREDITOR_ID = 'FR00ZZZDEMO00'

/** Business days between the approval of an order and the day its debit is planned. */
export const DEBIT_PLANNED_AFTER = 2

/** The reference of the mandate of an order's direct debit, from the subscription's own. */
export const mandateReference = (subscriptionReference: string): string =>
  `DEMO-MANDAT-${subscriptionReference}`

/** The method the holder chose, if any: an answer of the journey. */
export function chosenMethod(sub: Pick<Subscription, 'answers'>): PaymentMethod | null {
  const chosen = sub.answers.paymentMethod
  return chosen === 'direct_debit' || chosen === 'transfer' ? chosen : null
}

/**
 * The reference of a payment expected for a subscription (foundations 9): the subscription's own
 * for the first, then numbered, so a payment sent back and the one expected after it never share
 * one. Built from the subscription's reference, never from an earlier payment's.
 */
export const paymentReference = (subscriptionReference: string, earlier: number): string =>
  earlier === 0 ? `DEMO-${subscriptionReference}` : `DEMO-${subscriptionReference}-${earlier + 1}`

/** The reference of a refund sent for a subscription, numbered apart from the payments expected. */
export const refundReference = (subscriptionReference: string, earlier: number): string =>
  `DEMO-${subscriptionReference}-R${earlier + 1}`

/** An IBAN as ISO 13616 checks it: its first four characters moved to the end, mod 97 is 1. */
export function passesIbanCheck(iban: string): boolean {
  const compact = iban.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  const digits = `${compact.slice(4)}${compact.slice(0, 4)}`.replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  )
  return BigInt(digits) % 97n === 1n
}

/**
 * The IBAN dedicated to a subscription (foundations 9; the owner, #65): an alias of the fund's
 * cash account, one per order, so a transfer names its order without a reference to quote.
 * Built from the subscription's reference, which is unique, and never stored apart from its
 * payments: every transfer expected of the order shows the same one, and its two last groups of
 * four read as the reference does. Visibly fictitious (AGENTS.md, rule 9): check digits 00,
 * which no IBAN can have, a bank and a branch of zeros, and a key chosen so that it never passes
 * the check of a real one.
 */
export function dedicatedIbanOf(subscriptionReference: string): string {
  const name = subscriptionReference.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  const start = `FR00000000000000${name.slice(-8).padStart(8, '0')}0`
  const key = ['00', '01'].find((k) => !passesIbanCheck(`${start}${k}`))
  return `${start}${key}`.replace(/(.{4})(?=.)/g, '$1 ')
}

/** The amount the order asks to be paid, as it stands: its amount and its entry fee. */
export function askedAmount(sub: Subscription): number {
  const amount = sub.amount ?? 0
  return amount + Math.round((amount * (sub.entryFeeBp ?? 0)) / 10_000)
}

/** The method the order pays by as it stands: a debit only for a retail order that chose it. */
export const orderMethod = (sub: Pick<Subscription, 'answers' | 'channel'>): PaymentMethod =>
  sub.channel !== 'institutional' && chosenMethod(sub) === 'direct_debit'
    ? 'direct_debit'
    : 'transfer'

/** What a payment shows of its mandate: a copy, kept when the mandate is no longer in force. */
export type MandateShown = { reference: string; signedAt: string; creditorId: string }

/**
 * What the order asks to be paid, as it stands: its amount and its entry fee, by the method of
 * the order, with the mandate and the planned day of a direct debit, or the IBAN a transfer is
 * sent to. The method is the one written on the order at its signature (`methodOf`, debit.ts),
 * never a debit for an institutional subscription. A debit is planned once its mandate is
 * signed: with none in force (the account of the file changed) it has no day and waits for the
 * new one. One place, so the payment expected at the approval and the one expected after a
 * payment was sent back agree with the order.
 */
export function expectedOf(
  sub: Subscription,
  now: Date,
  mandate: { reference: string; signedAt: Date; creditorId: string } | null,
) {
  const method = orderMethod(sub)
  const debit = method === 'direct_debit' ? mandate : null
  const shown: MandateShown | null = debit && {
    reference: debit.reference,
    signedAt: debit.signedAt.toISOString(),
    creditorId: debit.creditorId,
  }
  return {
    expectedAmount: askedAmount(sub),
    method,
    mandate: shown,
    dedicatedIban: method === 'transfer' ? dedicatedIbanOf(sub.reference) : null,
    plannedOn: debit ? addBusinessDays(parisDay(now), DEBIT_PLANNED_AFTER) : null,
  }
}

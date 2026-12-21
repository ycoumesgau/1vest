import { and, eq } from 'drizzle-orm'
import * as t from '../db/schema'
import { record, type Tx, type Writer } from '../write'
import { askedAmount, expectedOf, paymentReference } from './expected'
import { mandateInForce } from './mandate'

type Subscription = typeof t.subscription.$inferSelect
type Payment = typeof t.payment.$inferSelect

/**
 * Where an order's money stands (foundations 9), in minor units. An order is paid by the sum of
 * its payments: each transfer received is a line, each refund sent is a line, and what counts
 * is their net.
 */
export type Funds = {
  /** What the order asks as it stands: its amount and its entry fee. */
  asked: number
  /** Transfers received and matched. */
  matched: number
  /** Transfers received and still to check: nobody has matched them or sent them back yet. */
  toCheck: number
  /** Direct debits collected and inside their clearing delay: matched by themselves after it. */
  clearing: number
  /** Refunds sent to the payer while the order lives. */
  refunded: number
  /** Matched, less refunded: the money the order holds for good. */
  net: number
  /** What is still to be paid, once the money to check or clearing is counted: never below zero. */
  remainder: number
  /** What the order holds beyond what it asks, to refund: never below zero. */
  surplus: number
  /**
   * Whether every payment received is matched or sent back, no debit is inside its delay, and
   * their net is what is asked.
   */
  settled: boolean
}

/** The funds of an order, from its payment lines. */
export function fundsFrom(sub: Subscription, rows: readonly Payment[]): Funds {
  const sum = (lines: readonly Payment[], amount: (p: Payment) => number | null) =>
    lines.reduce((total, p) => total + (amount(p) ?? 0), 0)
  const incoming = rows.filter((p) => p.direction === 'incoming')
  const pending = incoming.filter((p) => p.status === 'received' || p.status === 'mismatch')
  // A debit collected waits for its delay, not for anybody's check (6.4).
  const inDelay = (p: Payment) => p.status === 'received' && p.method === 'direct_debit'
  const asked = askedAmount(sub)
  const matched = sum(
    incoming.filter((p) => p.status === 'matched'),
    (p) => p.receivedAmount,
  )
  const toCheck = sum(
    pending.filter((p) => !inDelay(p)),
    (p) => p.receivedAmount,
  )
  const clearing = sum(pending.filter(inDelay), (p) => p.receivedAmount)
  const refunded = sum(
    rows.filter((p) => p.direction === 'outgoing' && p.status === 'refunded'),
    (p) => p.expectedAmount,
  )
  const net = matched - refunded
  return {
    asked,
    matched,
    toCheck,
    clearing,
    refunded,
    net,
    remainder: Math.max(asked - net - toCheck - clearing, 0),
    surplus: Math.max(net - asked, 0),
    settled: asked > 0 && pending.length === 0 && net === asked,
  }
}

/** The payment lines of an order, locked: every writer locks the order first, then these. */
export async function paymentsOf(tx: Tx, subscriptionId: string): Promise<Payment[]> {
  return tx
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, subscriptionId))
    .orderBy(t.payment.createdAt, t.payment.reference)
    .for('update')
}

/**
 * The payment expected on an IBAN (foundations 9; the owner, #65): how a transfer is attached to
 * its order, by the IBAN it arrives on and without a reference to quote. Locked. None when
 * nothing is expected there; the oldest, should two orders ever share an IBAN, so the caller
 * that acts for one order checks the payment is that order's.
 */
export async function expectedOn(tx: Tx, iban: string): Promise<Payment | undefined> {
  const [payment] = await tx
    .select()
    .from(t.payment)
    .where(
      and(
        eq(t.payment.dedicatedIban, iban),
        eq(t.payment.direction, 'incoming'),
        eq(t.payment.status, 'expected'),
      ),
    )
    .orderBy(t.payment.createdAt, t.payment.reference)
    .for('update')
  return payment
}

/** Whether a debit of the order was collected: inside its delay, or matched. */
export const debitCollected = async (tx: Tx, subscriptionId: string): Promise<boolean> =>
  (await paymentsOf(tx, subscriptionId)).some(
    (p) =>
      p.direction === 'incoming' &&
      p.method === 'direct_debit' &&
      ['received', 'matched'].includes(p.status),
  )

export async function fundsOf(tx: Tx, sub: Subscription): Promise<Funds> {
  return fundsFrom(sub, await paymentsOf(tx, sub.id))
}

/**
 * Keeps the one payment expected of an order equal to what is still to be paid: the order's
 * amount and fee, less the money it holds, the money to check or clearing included. None is
 * expected yet: one is, under the next reference, with the IBAN dedicated to the order when a
 * transfer is expected, or the mandate and the planned day of a direct debit. One is expected
 * for another amount, by another method or to another IBAN: it is rewritten in place, under its
 * reference. A debit is planned from the approval that expects it (`how.approved`): an order
 * approved again after a step back plans it anew, and a debit rewritten is planned from that
 * day. Nothing is left to pay: the one expected is `cancelled`. Each with its line. Returns the
 * payment expected now, if any.
 */
export async function expectRemainder(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  how: { replaces?: string; approved?: boolean } = {},
): Promise<{ id: string; created: boolean } | null> {
  const rows = await paymentsOf(tx, sub.id)
  const incoming = rows.filter((p) => p.direction === 'incoming')
  const open = incoming.find((p) => p.status === 'expected')
  const { remainder } = fundsFrom(sub, rows)
  const { method, mandate, dedicatedIban, plannedOn } = expectedOf(
    sub,
    w.now,
    await mandateInForce(tx, sub.id),
  )
  const line = { subjectType: 'payment', holderId: sub.holderId } as const
  if (remainder === 0) {
    if (!open) return null
    await tx.update(t.payment).set({ status: 'cancelled' }).where(eq(t.payment.id, open.id))
    await record(tx, w, {
      ...line,
      subjectId: open.id,
      action: 'payment.cancelled',
      before: { status: 'expected', expectedAmount: open.expectedAmount },
      after: { status: 'cancelled' },
    })
    return null
  }
  if (!open) {
    const [payment] = await tx
      .insert(t.payment)
      .values({
        subscriptionId: sub.id,
        direction: 'incoming',
        expectedAmount: remainder,
        method,
        mandate,
        dedicatedIban,
        plannedOn,
        currency: sub.currency,
        reference: paymentReference(sub.reference, incoming.length),
        createdAt: w.now,
      })
      .returning({ id: t.payment.id })
    await record(tx, w, {
      ...line,
      subjectId: payment?.id as string,
      action: 'payment.expected',
      after: {
        subscriptionId: sub.id,
        expectedAmount: remainder,
        method,
        ...(dedicatedIban ? { dedicatedIban } : {}),
        ...(plannedOn ? { plannedOn } : {}),
        ...(how.replaces ? { replaces: how.replaces } : {}),
      },
    })
    return { id: payment?.id as string, created: true }
  }
  const plannedAnew = how.approved === true && open.plannedOn !== plannedOn
  if (
    open.expectedAmount !== remainder ||
    open.method !== method ||
    open.dedicatedIban !== dedicatedIban ||
    (open.mandate?.reference ?? null) !== (mandate?.reference ?? null) ||
    plannedAnew
  ) {
    await tx
      .update(t.payment)
      .set({ expectedAmount: remainder, method, mandate, dedicatedIban, plannedOn })
      .where(eq(t.payment.id, open.id))
    await record(tx, w, {
      ...line,
      subjectId: open.id,
      action: 'payment.expected',
      before: {
        expectedAmount: open.expectedAmount,
        method: open.method,
        ...(open.dedicatedIban ? { dedicatedIban: open.dedicatedIban } : {}),
        ...(open.plannedOn ? { plannedOn: open.plannedOn } : {}),
      },
      after: {
        subscriptionId: sub.id,
        expectedAmount: remainder,
        method,
        ...(dedicatedIban ? { dedicatedIban } : {}),
        ...(plannedOn ? { plannedOn } : {}),
      },
    })
  }
  return { id: open.id, created: false }
}

import { and, desc, eq, isNull, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { debitOffered } from '../funds/as-of'
import { closeTasks, record, type Tx, type Writer } from '../write'
import { askedAmount, chosenMethod, type PaymentMethod } from './expected'
import { DEBIT_EXCEPTION_TASK } from './tasks'

type Subscription = typeof t.subscription.$inferSelect

/**
 * The direct debit of foundations 9: the method a retail investor pays by unless they choose
 * the transfer, while the total to pay is at or below a threshold; a clearing delay before a
 * collected debit counts as received. Both are house parameters (BO-94).
 */
export const DEBIT_THRESHOLD_PARAMETER = 'payments.direct_debit_threshold'
/** In minor units: 50,000 €. */
export const DEBIT_THRESHOLD_DEFAULT = 50_000_00
export const DEBIT_CLEARING_PARAMETER = 'payments.debit_clearing_days'
/** Business days between the collection of a debit and the day it counts as received. */
export const DEBIT_CLEARING_DEFAULT = 5

const positiveInteger = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0

async function parameter(tx: Tx | Database, key: string, fallback: number): Promise<number> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, key))
  return positiveInteger(row?.value) ? row.value : fallback
}

export const debitThreshold = (tx: Tx | Database) =>
  parameter(tx, DEBIT_THRESHOLD_PARAMETER, DEBIT_THRESHOLD_DEFAULT)
export const debitClearingDays = (tx: Tx | Database) =>
  parameter(tx, DEBIT_CLEARING_PARAMETER, DEBIT_CLEARING_DEFAULT)

/**
 * Whether the order may be paid by direct debit: a retail order whose total to pay, amount and
 * entry fee, is at or below the threshold. Above it, and for every institutional subscription,
 * the transfer is the only method.
 */
export const debitAllowed = (sub: Subscription, threshold: number): boolean =>
  sub.channel !== 'institutional' && askedAmount(sub) <= threshold

/**
 * The method of the order as it stands: the holder's choice, and with none the direct debit
 * where it is allowed. A debit chosen where it is not allowed is a transfer.
 */
export function methodOf(sub: Subscription, threshold: number): PaymentMethod {
  if (!debitAllowed(sub, threshold)) return 'transfer'
  return chosenMethod(sub) ?? 'direct_debit'
}

type DebitException = typeof t.debitException.$inferSelect

/** The exception of an order still open: asked, or approved and in force. */
export async function openDebitException(
  tx: Tx | Database,
  subscriptionId: string,
  lock = false,
): Promise<DebitException | null> {
  const query = tx
    .select()
    .from(t.debitException)
    .where(
      and(
        eq(t.debitException.subscriptionId, subscriptionId),
        isNull(t.debitException.endedAt),
        or(isNull(t.debitException.decision), eq(t.debitException.decision, 'approved')),
      ),
    )
  const [row] = lock ? await query.for('update') : await query
  return row ?? null
}

/**
 * The latest exception of an order not ended, as the back office reads it: asked, approved, or
 * refused until the middle office asks again.
 */
export async function latestDebitException(
  tx: Tx | Database,
  subscriptionId: string,
): Promise<DebitException | null> {
  const [row] = await tx
    .select()
    .from(t.debitException)
    .where(eq(t.debitException.subscriptionId, subscriptionId))
    .orderBy(desc(t.debitException.askedAt), desc(t.debitException.createdAt))
    .limit(1)
  return row && row.endedAt === null ? row : null
}

/** The limit an exception gives over a threshold: the total it names, once approved. */
export const limitWith = (threshold: number, exception: DebitException | null): number =>
  exception?.decision === 'approved' ? Math.max(threshold, exception.total) : threshold

/**
 * The total up to which an order may pay by direct debit: the threshold, or the total an
 * approved exception names (the owner, 2026-11-28: a debit above the threshold asked by the
 * back office, with a second person's approval). An exception only asked opens nothing. None,
 * -1, when the order's class did not offer the debit as the order was opened (BO-61 « Moyens
 * de paiement »): every path that chooses a method reads it here.
 */
export async function debitLimit(tx: Tx | Database, sub: Subscription): Promise<number> {
  if (!(await debitOffered(tx, sub))) return -1
  const threshold = await debitThreshold(tx)
  return limitWith(threshold, await openDebitException(tx, sub.id))
}

/**
 * An exception asked or approved ends, in the caller's transaction: the order's total rose above
 * it, the order ended without units, or its debit was sent back by the bank; one only asked
 * ends once the order is funded. A task
 * still asking compliance closes with it. The back office's lines alone.
 */
export async function endDebitException(
  tx: Tx,
  w: Writer,
  sub: Subscription,
  cause: 'total_raised' | 'order_ended' | 'order_funded' | 'debit_rejected',
): Promise<boolean> {
  const open = await openDebitException(tx, sub.id)
  if (!open) return false
  await tx
    .update(t.debitException)
    .set({ endedAt: w.now, endedAs: cause })
    .where(eq(t.debitException.id, open.id))
  await record(tx, w, {
    subjectType: 'subscription',
    subjectId: sub.id,
    holderId: sub.holderId,
    action: 'subscription.debit_exception_ended',
    before: { decision: open.decision ?? 'asked', total: open.total },
    after: { cause },
    staffOnly: true,
  })
  await closeTasks(tx, w, { subscriptionId: sub.id, kind: DEBIT_EXCEPTION_TASK })
  return true
}

import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { openTask, type Tx, type Writer } from '../write'

/** The middle office's task on a payment whose amount or payer does not match the order. */
export const MISMATCH_TASK = 'payment_mismatch'
/** Compliance's task on a payment received from a payer other than the holder (BO-80). */
export const ACCEPT_PAYER_TASK = 'accept_payer'
/**
 * The middle office's task on a transfer from another payer that compliance refused (BO-80, D3
 * v205): it sends the transfer back whole, the sending back not being compliance's to do.
 */
export const RETURN_TRANSFER_TASK = 'return_transfer'
/** The middle office's task on an order that holds more than it asks: the surplus to refund. */
export const REFUND_SURPLUS_TASK = 'refund_surplus'
/** The middle office's task on an order whose debit the bank sent back: a transfer is asked. */
export const DEBIT_REJECTED_TASK = 'debit_rejected'
/** Compliance's task on a direct debit above the threshold the middle office asked for. */
export const DEBIT_EXCEPTION_TASK = 'debit_exception'

/** The line of compliance's refusal of another payer (BO-80, D3 v205), staff only. */
export const PAYER_REFUSED = 'payment.payer_refused'

/** Whether compliance refused the payer of this transfer: then the middle office sends it back. */
export async function payerRefused(tx: Tx | Database, paymentId: string): Promise<boolean> {
  const [line] = await tx
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'payment'),
        eq(t.timelineEvent.subjectId, paymentId),
        eq(t.timelineEvent.action, PAYER_REFUSED),
      ),
    )
    .limit(1)
  return line !== undefined
}

/**
 * The task of a payment to check. A wrong amount is the middle office's. Another payer is
 * compliance's first (BO-80, PRD 30): it accepts the payer with a document of the holder, or
 * refuses it, and only then does the middle office send the transfer back
 * (`RETURN_TRANSFER_TASK`), so the middle office is given no task it cannot act on yet (#897,
 * D3 v205). One place, so the payment received and the order approved again with its payment
 * still to check open the same one: a payer compliance already refused reopens the middle
 * office's sending back, never a decision compliance can no longer take.
 */
export async function openMismatchTasks(
  tx: Tx,
  w: Writer,
  payment: { id: string; subscriptionId: string | null; mismatchReason: string | null },
) {
  const of = { subscriptionId: payment.subscriptionId, paymentId: payment.id }
  if (payment.mismatchReason === 'payer' && (await payerRefused(tx, payment.id))) {
    await openTask(tx, w, { kind: RETURN_TRANSFER_TASK, role: 'middle_office', ...of })
  } else if (payment.mismatchReason === 'payer') {
    await openTask(tx, w, { kind: ACCEPT_PAYER_TASK, role: 'compliance', ...of })
  } else {
    await openTask(tx, w, { kind: MISMATCH_TASK, role: 'middle_office', ...of })
  }
}

/** The task of a surplus to refund, once per order while it is open. */
export async function openSurplusTask(tx: Tx, w: Writer, subscriptionId: string) {
  const [open] = await tx
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.subscriptionId, subscriptionId),
        eq(t.task.kind, REFUND_SURPLUS_TASK),
        eq(t.task.status, 'open'),
      ),
    )
  if (!open) {
    await openTask(tx, w, { kind: REFUND_SURPLUS_TASK, role: 'middle_office', subscriptionId })
  }
}

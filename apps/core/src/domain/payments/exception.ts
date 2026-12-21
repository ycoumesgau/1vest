import { eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { debitOffered } from '../funds/as-of'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { closeTasks, openTask, record, type Tx, type Writer } from '../write'
import { debitThreshold, openDebitException } from './debit'
import { askedAmount } from './expected'
import { paymentsOf } from './funds'
import { METHOD_OPEN, RECEIVED } from './service'
import { DEBIT_EXCEPTION_TASK } from './tasks'

export type DebitException = typeof t.debitException.$inferSelect

/**
 * An exception as a write answers it: what the back office's read shows of it
 * (`paymentMethod.exception`), never its authors' ids (the domain API, « Answers »).
 */
export const shownException = (e: DebitException) => ({
  status: e.decision ?? 'asked',
  total: e.total,
  reason: e.reason,
  askedAt: e.askedAt,
  decidedAt: e.decidedAt,
  decisionReason: e.decisionReason,
})

/** From the order's first filling until it is funded: where its method may still change. */
const ASKABLE: readonly string[] = ['draft', ...METHOD_OPEN]

async function orderFor(tx: Tx, id: string) {
  const [sub] = await tx
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
    .for('update')
  return sub ?? null
}

async function received(tx: Tx, subscriptionId: string) {
  return (await paymentsOf(tx, subscriptionId)).some(
    (p) => p.direction === 'incoming' && RECEIVED.includes(p.status),
  )
}

/**
 * A direct debit above the threshold (the owner, 2026-11-28: « ça peut être initié depuis le
 * back office au-dessus de la limite […] ça met juste une alerte comme quoi on dépasse le seuil
 * et on obtient une validation »). The middle office asks it on a retail order whose total is
 * above the threshold, with a reason (the client's agreement), while nothing was received; the
 * answer carries the alert, the threshold and the gap. Compliance decides it, as another
 * person: a task asks it. The exception opens nothing until approved, and never signs a mandate.
 */
export async function askDebitException(
  db: Database,
  w: Writer,
  subscriptionId: string,
  reason: string | null | undefined,
): Promise<Outcome<DebitException & { threshold: number; gap: number }>> {
  const decision = await authorize(db, w.rights, 'payment.ask_debit_exception', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const why = reason?.trim()
  if (!why) return invalid({ reason: 'required' })
  return atomically(db, async (tx) => {
    const sub = await orderFor(tx, subscriptionId)
    if (!sub) return notFound()
    // Nor an order whose class did not offer the debit when it was opened (BO-61).
    if (
      sub.channel === 'institutional' ||
      sub.holderId === null ||
      !(await debitOffered(tx, sub))
    ) {
      return invalid({ paymentMethod: 'transfer_only' })
    }
    if (!ASKABLE.includes(sub.status)) return wrongStatus(sub.status)
    const total = askedAmount(sub)
    const threshold = await debitThreshold(tx)
    if (total <= threshold) return invalid({ total: 'within_threshold' })
    if (await received(tx, sub.id)) return invalid({ paymentMethod: 'payment_received' })
    if (await openDebitException(tx, sub.id, true)) return invalid({ exception: 'already_open' })
    const [row] = await tx
      .insert(t.debitException)
      .values({
        subscriptionId: sub.id,
        total,
        reason: why,
        askedBy: w.rights.userId,
        askedAt: w.now,
      })
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: 'subscription.debit_exception_asked',
      after: { total, threshold },
      reason: why,
      staffOnly: true,
    })
    await openTask(tx, w, {
      kind: DEBIT_EXCEPTION_TASK,
      role: 'compliance',
      subscriptionId: sub.id,
    })
    const asked = row as DebitException
    return ok({ ...asked, threshold, gap: total - threshold })
  })
}

/**
 * Compliance's decision on a debit above the threshold: `approve`, or `refuse` with a reason.
 * Four eyes: the user who asked never decides, whatever roles they hold (and the table refuses
 * it too). Approved, the order may pay by debit up to the total asked, where nothing was
 * received yet: the client signs the mandate with the form, or by « Régler par prélèvement ».
 */
export async function decideDebitException(
  db: Database,
  w: Writer,
  subscriptionId: string,
  input: { decision: 'approve' | 'refuse'; reason?: string | null },
): Promise<Outcome<DebitException>> {
  const decision = await authorize(db, w.rights, 'payment.decide_debit_exception', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const why = input.reason?.trim() || null
  if (input.decision === 'refuse' && !why) return invalid({ reason: 'required' })
  return atomically(db, async (tx) => {
    const sub = await orderFor(tx, subscriptionId)
    if (!sub) return notFound()
    const open = await openDebitException(tx, sub.id, true)
    if (!open || open.decision !== null) return invalid({ exception: 'none_asked' })
    if (open.askedBy === w.rights.userId) return invalid({ exception: 'asked_by_you' })
    if (input.decision === 'approve') {
      if (!ASKABLE.includes(sub.status)) return wrongStatus(sub.status)
      if (await received(tx, sub.id)) return invalid({ paymentMethod: 'payment_received' })
    }
    const [row] = await tx
      .update(t.debitException)
      .set({
        decision: input.decision === 'approve' ? 'approved' : 'refused',
        decidedBy: w.rights.userId,
        decidedAt: w.now,
        decisionReason: why,
      })
      .where(eq(t.debitException.id, open.id))
      .returning()
    await record(tx, w, {
      subjectType: 'subscription',
      subjectId: sub.id,
      holderId: sub.holderId,
      action: 'subscription.debit_exception_decided',
      before: { decision: 'asked' },
      after: { decision: row?.decision, total: open.total },
      reason: why,
      staffOnly: true,
    })
    await closeTasks(tx, w, { subscriptionId: sub.id, kind: DEBIT_EXCEPTION_TASK })
    return ok(row as DebitException)
  })
}

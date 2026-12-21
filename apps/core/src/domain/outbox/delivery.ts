import { and, asc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

export type OutboxRow = typeof t.outboxMessage.$inferSelect

/**
 * What became of one message. `held`: kept, not sent, because the demo mailbox, its transport
 * or the push service is not there yet (lot 0 brief: until it exists, sending is a stub).
 * `failed` with `retry` comes back after a pause; without it, the message stays failed and the
 * back office's log shows why.
 */
export type Delivery =
  | { status: 'sent'; providerMessageId: string }
  | { status: 'held'; reason: string }
  | { status: 'failed'; error: string; retry: boolean }
  /** Not now, and not counted as an attempt: it is taken again at `until` (a push at night). */
  | { status: 'deferred'; until: Date }
  /** Already sent with another message of the same run (grouped reminders): nothing to record. */
  | { status: 'grouped' }

/** One message, and the others this run claimed (`batch`), which only it may group with it. */
export type Deliver = (row: OutboxRow, batch?: readonly OutboxRow[]) => Promise<Delivery>

/** A message is taken this many times in all, a transient failure included. */
export const MAX_ATTEMPTS = 3
/** Minutes before the next try: 2, then 4. */
export const backoffMinutes = (attempts: number) => 2 ** attempts
/**
 * Minutes a taken message is kept from another run. A run that stops before it records the
 * outcome (a timeout, a lost connection) leaves the message to the run after this lease, so
 * the delivery is at least once. The lease is longer than any Vercel function may run (800 s
 * at most, on any plan), so a message being sent is never taken by another run.
 */
export const LEASE_MINUTES = 15

export type DeliveryReport = {
  sent: number
  held: number
  failed: number
  retried: number
  deferred: number
}

const at = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60_000)

/**
 * Takes the pending messages that are due, oldest first, and hands each to `deliver`.
 *
 * Taking and recording are separate, short transactions, and nothing is sent inside one: the
 * rows are claimed (locked with SKIP LOCKED, their attempt counted, a lease set) and committed
 * before any is handed over, then each outcome is written on its own. So two runs at once never
 * take the same message, and a run that fails half-way does not hand again what already left.
 * A message whose lease ran out after its last attempt is failed without being handed over.
 * A delivery is not a business change: it writes no timeline row, only the message's status.
 */
/** The messages one delivery run claims at most. */
export const DELIVERY_BATCH = 20

export async function deliverPending(
  db: Database,
  deliver: Deliver,
  options: { now?: Date; limit?: number } = {},
): Promise<DeliveryReport> {
  const now = options.now ?? new Date()
  const report: DeliveryReport = { sent: 0, held: 0, failed: 0, retried: 0, deferred: 0 }
  const claimed = await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: t.outboxMessage.id, attempts: t.outboxMessage.attempts })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.status, 'pending'),
          or(isNull(t.outboxMessage.notBefore), lte(t.outboxMessage.notBefore, now)),
        ),
      )
      .orderBy(asc(t.outboxMessage.createdAt), asc(t.outboxMessage.id))
      .limit(options.limit ?? DELIVERY_BATCH)
      .for('update', { skipLocked: true })
    const spent = due.filter((r) => r.attempts >= MAX_ATTEMPTS).map((r) => r.id)
    const live = due.filter((r) => r.attempts < MAX_ATTEMPTS).map((r) => r.id)
    if (spent.length > 0) {
      await tx
        .update(t.outboxMessage)
        .set({ status: 'failed', lastError: 'lease_expired' })
        .where(inArray(t.outboxMessage.id, spent))
      report.failed += spent.length
    }
    if (live.length === 0) return []
    return tx
      .update(t.outboxMessage)
      .set({ attempts: sql`${t.outboxMessage.attempts} + 1`, notBefore: at(now, LEASE_MINUTES) })
      .where(inArray(t.outboxMessage.id, live))
      .returning()
  })
  claimed.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
  for (const row of claimed) {
    let result: Delivery
    try {
      result = await deliver(row, claimed)
    } catch (error) {
      // A thrown error's text may hold a host or a user name: the log gets its kind only, the
      // server's log the rest.
      console.error('outbox delivery failed', row.id, error)
      result = { status: 'failed', error: thrownCode(error), retry: true }
    }
    const mine = and(eq(t.outboxMessage.id, row.id), eq(t.outboxMessage.status, 'pending'))
    if (result.status === 'grouped') continue
    if (result.status === 'sent') {
      report.sent++
      await db
        .update(t.outboxMessage)
        .set({
          status: 'sent',
          sentAt: now,
          providerMessageId: clean(result.providerMessageId),
          lastError: null,
        })
        .where(mine)
    } else if (result.status === 'deferred') {
      report.deferred++
      await db
        .update(t.outboxMessage)
        .set({ attempts: sql`${t.outboxMessage.attempts} - 1`, notBefore: result.until })
        .where(mine)
    } else if (result.status === 'held') {
      report.held++
      await db
        .update(t.outboxMessage)
        .set({ status: 'held', lastError: deliveryCode(result.reason) })
        .where(mine)
    } else if (result.retry && row.attempts < MAX_ATTEMPTS) {
      report.retried++
      await db
        .update(t.outboxMessage)
        .set({
          lastError: deliveryCode(result.error),
          notBefore: at(now, backoffMinutes(row.attempts)),
        })
        .where(mine)
    } else {
      report.failed++
      await db
        .update(t.outboxMessage)
        .set({ status: 'failed', lastError: deliveryCode(result.error) })
        .where(mine)
    }
  }
  return report
}

/**
 * A text stored and shown in the log: cut short, never a stack, and without the characters
 * Postgres refuses in text (a NUL would make the outcome impossible to record).
 */
function clean(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are the point
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').slice(0, 200)
}

/**
 * A delivery's reason or error as the log keeps it: a code only (issue #160), so that a
 * transport's text, which may quote a recipient, is never stored nor shown.
 */
export function deliveryCode(text: string): string {
  // A snake_case word, then at most a class name (`thrown:TypeError`): no dot, dash or « @ »,
  // so an address or its local part never fits. The transport of #3 maps its errors to such codes.
  return /^[a-z][a-z0-9_]{0,63}(?::[A-Z][A-Za-z0-9]{0,63})?$/.test(text) ? text : 'transport_error'
}

function thrownCode(error: unknown): string {
  return `thrown:${error instanceof Error ? error.name : typeof error}`
}

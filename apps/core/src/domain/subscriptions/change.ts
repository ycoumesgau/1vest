import { and, desc, eq, like } from 'drizzle-orm'
import * as t from '../db/schema'
import type { Tx } from '../write'

/** The terms of an order the adviser answers a change with (INV-52): its amount and its fee. */
const TERMS = ['amount', 'entryFeeBp'] as const

type Line = {
  action: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

const movesStatus = (l: Line) =>
  typeof l.after?.status === 'string' && l.after.status !== l.before?.status

// No fee is 0 % (`fill` stores what it is sent, the portal sends none for an empty field).
const term = (side: Record<string, unknown> | null, k: (typeof TERMS)[number]) =>
  k === 'entryFeeBp' ? (side?.[k] ?? 0) : side?.[k]

const changesTerms = (l: Line) =>
  l.action === 'subscription.filled' &&
  TERMS.some((k) => k in (l.after ?? {}) && term(l.after, k) !== term(l.before, k))

/**
 * Whether the change the client asked (INV-52, `subscription.ask_change`) is still unanswered: the
 * newest of the order's lines that ask a change, move its status, or change its amount or fee is
 * the request itself (D2 v116, PAR-32 state 5), after the partner portal's `changeAsked`. The adviser
 * answers by changing the amount or the fee, or by sending the order back; until then they
 * cannot attest it again unchanged. Unlike the portal, which reads what its audience sees, every
 * line of the order counts, a fee set where there was none too.
 */
export async function changeOpen(tx: Tx, subscriptionId: string): Promise<boolean> {
  const lines = await tx
    .select({
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, subscriptionId),
        like(t.timelineEvent.action, 'subscription.%'),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const newest = lines.find(
    (l) => l.action === 'subscription.ask_change' || movesStatus(l) || changesTerms(l),
  )
  return newest?.action === 'subscription.ask_change'
}

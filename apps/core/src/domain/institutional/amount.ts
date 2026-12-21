import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

type Subscription = typeof t.subscription.$inferSelect

/** The lines of the LP team on the commitment's amount (INV-67, #721 points 25.6 and 26). */
export const AMOUNT_ACTIONS = [
  'subscription.amount_set',
  'subscription.amount_confirmed',
  'subscription.amount_unconfirmed',
] as const

/**
 * Where the commitment's amount stands (D1 (suite) v11 `EngagementMontant`, #721 point 26):
 * - `byOnevest`: the amount 1vest entered when it opened the subscription (BO-23, Salesforce,
 *   the seed), the first change's `before` once the team changed it; null for an order a member
 *   of the team started, whose amount 1vest never gave.
 * - `unconfirmed`: the amount is still exactly 1vest's and the team's last line on it is not a
 *   confirmation (none yet, an unticking, or a change back to it): « 1 montant à confirmer »,
 *   and phase 4 waits on it. Never once a signature is given: the commitment is frozen as signed.
 * - `confirmed`: who confirmed 1vest's amount and when, while it holds.
 */
export type AmountState = {
  byOnevest: number | null
  unconfirmed: boolean
  confirmed: { userId: string; at: Date } | null
}

export async function amountStateOf(
  db: Database | Tx,
  sub: Pick<Subscription, 'id' | 'initiatorUserId' | 'amount' | 'channel'>,
): Promise<AmountState> {
  const none: AmountState = { byOnevest: null, unconfirmed: false, confirmed: null }
  if (sub.channel !== 'institutional') return none
  if (sub.initiatorUserId) {
    const [initiator] = await db
      .select({ audience: t.appUser.audience })
      .from(t.appUser)
      .where(eq(t.appUser.id, sub.initiatorUserId))
    if (initiator?.audience === 'investor') return none
  }
  const lines = await db
    .select({
      action: t.timelineEvent.action,
      actor: t.timelineEvent.actorUserId,
      before: t.timelineEvent.before,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, sub.id),
        inArray(t.timelineEvent.action, [...AMOUNT_ACTIONS]),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  const firstSet = lines.find((l) => l.action === 'subscription.amount_set')
  const before = firstSet?.before?.amount
  const byOnevest = firstSet ? (typeof before === 'number' ? before : null) : sub.amount
  if (byOnevest === null || byOnevest <= 0 || sub.amount !== byOnevest) {
    return { ...none, byOnevest }
  }
  const last = lines.at(-1)
  const confirmed =
    last?.action === 'subscription.amount_confirmed' && last.actor
      ? { userId: last.actor, at: last.at }
      : null
  if (confirmed) return { byOnevest, unconfirmed: false, confirmed }
  // The first signature froze the commitment as signed (INV-68): nothing is asked of it any
  // more, which also lets an order signed in part before this confirmation existed finish.
  const [signed] = await db
    .select({ id: t.signature.id })
    .from(t.signature)
    .where(eq(t.signature.subscriptionId, sub.id))
    .limit(1)
  return { byOnevest, unconfirmed: !signed, confirmed: null }
}

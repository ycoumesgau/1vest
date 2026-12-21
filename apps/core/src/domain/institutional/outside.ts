import { and, eq, gt, inArray, isNull, lte, notInArray, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * The outside adviser on an entity's file (#721 point 28.8): a preparer whose grant is on one
 * institutional subscription alone fills the items of the file of the entity selected for it,
 * while that grant lasts. He assigns, provides, replaces and asks a waiver on them, and reads
 * their threads; nothing else of the entity's file (its blocks, its sending, its other orders'
 * items), which stays `file.fill`'s.
 */

/** An order past these acts on nothing more (as `addRequirement` closes them). */
export const ORDER_CLOSED = [
  'rejected',
  'cancelled',
  'units_issued',
  'commitment_confirmed',
] as const
const CLOSED = ORDER_CLOSED

type Item = { investorFileId: string | null; subscriptionId: string | null }

/**
 * The institutional orders of the holder, not closed, that the reader prepares by a
 * subscription-scope grant in force (`subscription.fill` on each).
 */
export async function preparedOrders(
  db: Database | Tx,
  rights: Rights,
  holderId: string,
): Promise<string[]> {
  if (rights.audience !== 'investor') return []
  // A reader of the order is refused by `subscription.fill` below.
  const ids = rights.grants.filter((g) => g.scope === 'subscription').map((g) => g.targetId)
  if (ids.length === 0) return []
  const rows = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(
        inArray(t.subscription.id, ids),
        eq(t.subscription.holderId, holderId),
        eq(t.subscription.channel, 'institutional'),
        notInArray(t.subscription.status, [...CLOSED]),
      ),
    )
  const out: string[] = []
  for (const r of rows) {
    const fill = await authorize(db, rights, 'subscription.fill', {
      kind: 'subscription',
      id: r.id,
    })
    if (fill.allowed) out.push(r.id)
  }
  return out
}

/**
 * Whether the reader acts on this item as an outside adviser: an item of the entity's current
 * file, or of the very order he prepares.
 */
export async function adviserActsOn(
  db: Database | Tx,
  rights: Rights,
  item: Item,
  holderId: string,
  currentFileId: string | null,
): Promise<boolean> {
  if (item.investorFileId && item.investorFileId !== currentFileId) return false
  const orders = await preparedOrders(db, rights, holderId)
  if (orders.length === 0) return false
  return item.investorFileId ? true : orders.includes(item.subscriptionId as string)
}

/**
 * The outside advisers an item may be given to: preparers in force on one institutional order of
 * the holder (the order itself, for one of its items), whose account is open.
 */
export async function advisersOf(
  db: Database | Tx,
  item: Item,
  holderId: string,
  now = new Date(),
): Promise<string[]> {
  const orders = item.investorFileId
    ? (
        await db
          .select({ id: t.subscription.id })
          .from(t.subscription)
          .where(
            and(
              eq(t.subscription.holderId, holderId),
              eq(t.subscription.channel, 'institutional'),
              notInArray(t.subscription.status, [...CLOSED]),
            ),
          )
      ).map((s) => s.id)
    : [item.subscriptionId as string]
  if (orders.length === 0) return []
  const rows = await db
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
    .where(
      and(
        eq(t.accessGrant.scope, 'subscription'),
        inArray(t.accessGrant.subscriptionId, orders),
        eq(t.accessGrant.role, 'preparer'),
        isNull(t.accessGrant.revokedAt),
        lte(t.accessGrant.startsAt, now),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
        isNull(t.appUser.disabledAt),
      ),
    )
  return rows.map((r) => r.userId)
}

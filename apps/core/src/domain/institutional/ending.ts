import { and, asc, eq, gt, isNotNull, isNull, lte, or } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { notFound, type Outcome, ok } from '../outcome'
import { adminsOf, lastDay } from './ended'

/**
 * « Votre accès prend fin le 31/12/2026 » (D1 suite v52 `EquipeEtats` 9 b, v55 #1174): the
 * reminder on the home of a person whose access is one subscription with an end, 30 days before
 * its last day; never an e-mail (D1). The access that ends first, unless another access in force
 * keeps the same order open after it (a new invitation, the entity's or the group's): its last day, the order's fund
 * and entity, and who manages the team, by name, to ask for more time. Nothing else of the order.
 */
export type EndingAccess = {
  /**
   * The last day the access holds, as set at the invitation (the day before its stored end, read
   * as `ended.ts` reads it), compared with today in Paris.
   */
  endsAt: string
  fund: string
  /** The entity whose order it is; null for an order with no entity yet. */
  entity: string | null
  /** The group's team administrators in force, by name. */
  admins: string[]
}

/** How many days before its last day the reminder shows (D1 suite v52 9 b). */
export const ENDING_NOTICE_DAYS = 30

const DAY = 86_400_000

export async function endingAccess(
  db: Database,
  rights: Rights,
  now: Date = new Date(),
): Promise<Outcome<EndingAccess>> {
  if (rights.audience !== 'investor') return notFound()
  const inForce = and(
    eq(t.accessGrant.userId, rights.userId),
    isNull(t.accessGrant.revokedAt),
    lte(t.accessGrant.startsAt, now),
    or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
  )
  const grants = await db
    .select({
      subscriptionId: t.accessGrant.subscriptionId,
      endsAt: t.accessGrant.endsAt,
      fund: t.fund.name,
      holderId: t.subscription.holderId,
      groupId: t.subscription.clientGroupId,
    })
    .from(t.accessGrant)
    .innerJoin(t.subscription, eq(t.subscription.id, t.accessGrant.subscriptionId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(and(inForce, isNotNull(t.accessGrant.subscriptionId), isNotNull(t.accessGrant.endsAt)))
    .orderBy(asc(t.accessGrant.endsAt))
  // Every grant in force, to tell whether another one keeps the same order open past that end.
  const all = await db.select().from(t.accessGrant).where(inForce)
  const today = Date.parse(parisDay(now))
  for (const grant of grants) {
    const ends = grant.endsAt as Date
    const [holder] = grant.holderId
      ? await db
          .select({ name: t.organisation.legalName, groupId: t.holder.clientGroupId })
          .from(t.holder)
          .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
          .where(eq(t.holder.id, grant.holderId))
      : []
    const groupId = holder?.groupId ?? grant.groupId
    // Extended by a new invitation, or covered by an access to its entity or its group: the
    // order stays open after that day, so nothing ends (« vous ne verrez plus » would be false).
    const kept = all.some(
      (g) =>
        (g.endsAt === null || g.endsAt > ends) &&
        ((g.subscriptionId !== null && g.subscriptionId === grant.subscriptionId) ||
          (g.holderId !== null && g.holderId === grant.holderId) ||
          (g.clientGroupId !== null && g.clientGroupId === groupId)),
    )
    if (kept) continue
    const last = lastDay(ends)
    if (Date.parse(last) - today > ENDING_NOTICE_DAYS * DAY) return notFound()
    return ok({
      endsAt: last,
      fund: grant.fund,
      entity: holder?.name ?? null,
      admins: groupId ? await adminsOf(db, groupId, now) : [],
    })
  }
  return notFound()
}

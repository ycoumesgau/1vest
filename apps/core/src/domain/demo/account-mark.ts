import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * The mark an account a visitor created writes with (PRD 50, 6.2; guided journeys ADR, the
 * display filter): the mark of the holder it owns, else its own, never the browser's. Such an
 * account sees its rows on any device, so the device is not who it plays with: an invitation is
 * opened on the client's phone while the adviser and the back office stay on the presenter's
 * browser. Its file's review, its orders and its requests then show where its holder shows.
 * Null when the account carries no mark at all (the seed's).
 */
export async function accountMark(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<string | null> {
  const [held] = await db
    .select({ mark: t.holder.visitorId })
    .from(t.accessGrant)
    .innerJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
    .where(
      and(
        eq(t.accessGrant.userId, userId),
        eq(t.accessGrant.scope, 'holder'),
        isNull(t.accessGrant.revokedAt),
        isNotNull(t.holder.visitorId),
      ),
    )
    .orderBy(asc(t.accessGrant.startsAt))
    .limit(1)
  if (held?.mark) return held.mark
  const [own] = await db
    .select({ mark: t.appUser.visitorId })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
    .limit(1)
  return own?.mark ?? null
}

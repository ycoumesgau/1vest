import { and, eq, sql } from 'drizzle-orm'
import { profileUserIds } from '../auth/demo'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { SIGN_UP_ORIGIN } from '../outbox/outside'

/**
 * Whether the account is a demo profile (D1 v224 `ProfilDemo`, `SecuritePreferencesDemo`): an
 * account of the seed, which the picker opens to any visitor or whose codes go to the demo
 * mailbox. An account born of the sign-up is its holder's own; then a profile of the picker is a
 * demo profile, though the seed's story records its invitation (Groupe Montclar's contact); then
 * an account with no `auth.account_created` line is the seed's; one born of an invitation is not.
 */
export async function isDemoProfile(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<boolean> {
  const [born] = await db
    .select({ by: sql<string | null>`${t.timelineEvent.after}->>'by'` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.subjectId, userId),
        eq(t.timelineEvent.action, 'auth.account_created'),
      ),
    )
    .orderBy(t.timelineEvent.occurredAt)
    .limit(1)
  if (born?.by === SIGN_UP_ORIGIN) return false
  if (profileUserIds().has(userId)) return true
  return !born
}

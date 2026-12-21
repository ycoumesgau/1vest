import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, type Outcome, ok } from '../outcome'

/**
 * Marks the session's own notifications read. Not a business change: no timeline row, no
 * outbox; another user's notification is ignored, as if it did not exist.
 */
export async function markRead(
  db: Database,
  rights: Rights,
  ids: string[],
  now = new Date(),
): Promise<Outcome<{ read: number }>> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100)
    return invalid({ ids: 'required' })
  if (!ids.every((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id))) {
    return invalid({ ids: 'invalid' })
  }
  const rows = await db
    .update(t.notification)
    .set({ readAt: now })
    .where(
      and(
        inArray(t.notification.id, ids),
        eq(t.notification.recipientUserId, rights.userId),
        isNull(t.notification.readAt),
      ),
    )
    .returning({ id: t.notification.id })
  return ok({ read: rows.length })
}

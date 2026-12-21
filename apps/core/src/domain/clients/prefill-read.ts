import { and, eq, sql } from 'drizzle-orm'
import * as t from '../db/schema'
import { DOCUMENT_READ } from '../demo/caps'
import type { Tx } from '../write'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Whether `readingId` names a prefill reading this user made, in this firm when one is named: a
 * value saved from it is then the reading's proposal accepted (foundations 11.1, rule 3), on the
 * creation of the client (its firm's reading) and on the blocks of its file.
 */
export async function prefillReadBy(
  db: Pick<Tx, 'select'>,
  userId: string,
  readingId: string,
  firmId?: string,
): Promise<boolean> {
  if (!UUID.test(readingId)) return false
  const [row] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, DOCUMENT_READ),
        eq(t.timelineEvent.actorUserId, userId),
        sql`${t.timelineEvent.after}->>'prefillReadingId' = ${readingId}`,
        firmId
          ? and(
              eq(t.timelineEvent.subjectType, 'adviser_firm'),
              eq(t.timelineEvent.subjectId, firmId),
            )
          : undefined,
      ),
    )
    .limit(1)
  return Boolean(row)
}

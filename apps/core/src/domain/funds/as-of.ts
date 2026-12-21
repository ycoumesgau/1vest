import { and, asc, eq, gt } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

type ShareClass = typeof t.shareClass.$inferSelect
type Fund = typeof t.fund.$inferSelect

/**
 * A row as it stood at an instant (BO-61: « s'applique aux nouvelles souscriptions
 * uniquement »): an order is held to what its fund and its class offered when it was opened.
 * Each change of BO-61 is an `<subject>.updated` line with what each field was; the first line
 * after the instant that names a field gives its value then.
 */
async function rowAt<Row extends { id: string; updatedAt: Date }>(
  db: Tx | Database,
  subjectType: 'share_class' | 'fund',
  row: Row,
  at: Date,
): Promise<Row> {
  if (row.updatedAt.getTime() <= at.getTime()) return row
  const lines = await db
    .select({ before: t.timelineEvent.before })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, subjectType),
        eq(t.timelineEvent.subjectId, row.id),
        eq(t.timelineEvent.action, `${subjectType}.updated`),
        gt(t.timelineEvent.occurredAt, at),
      ),
    )
    .orderBy(asc(t.timelineEvent.occurredAt), asc(t.timelineEvent.id))
  const then: Record<string, unknown> = { ...row }
  const seen = new Set<string>()
  for (const { before } of lines) {
    for (const [key, value] of Object.entries((before ?? {}) as Record<string, unknown>)) {
      if (seen.has(key) || !Object.hasOwn(row, key)) continue
      seen.add(key)
      then[key] = value
    }
  }
  return then as Row
}

/** A share class as it stood at an instant: the order's, at its opening. */
export function classAt(db: Tx | Database, cls: ShareClass, at: Date): Promise<ShareClass> {
  return rowAt(db, 'share_class', cls, at)
}

/** A fund as it stood at an instant: its regime, lock-up, calendar and periods, for an order. */
export function fundAt(db: Tx | Database, fund: Fund, at: Date): Promise<Fund> {
  return rowAt(db, 'fund', fund, at)
}

/** Whether the class of this order offered the direct debit when the order was opened. */
export async function debitOffered(
  db: Tx | Database,
  sub: { shareClassId: string | null; createdAt: Date },
): Promise<boolean> {
  if (!sub.shareClassId) return true
  const [cls] = await db.select().from(t.shareClass).where(eq(t.shareClass.id, sub.shareClassId))
  if (!cls) return true
  return (await classAt(db, cls, sub.createdAt)).paymentMethods.includes('direct_debit')
}

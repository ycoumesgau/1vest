import { and, count, eq, gte, inArray, isNotNull, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDayStart } from '../outbox/outside'
import { limitOf } from './limit-value'

/**
 * Each journey to play whose run has a file: made at its start (`prepare.ts` says what each entry
 * needs), or by the visitor during the run (J2's adviser, J3).
 */
export const PREPARED: ReadonlySet<string> = new Set([
  'J1',
  'J2',
  'J3',
  'J4',
  'J5',
  'J6',
  'J7',
  'J10',
])

/**
 * The starts that make a file, by day (guided journeys ADR, « Limits »): each makes a client, an
 * account, their pieces and an order. A visitor plays a few journeys a day; the platform's
 * ceiling holds a demonstration's day with room to spare and keeps a script from filling the
 * database. Counted from midnight in Paris, as the other ceilings of the demo. Set in the CMS
 * like every cap (`limit-value.ts`), the code's value standing while none is written there.
 */
export const PREPARED_STARTS = {
  visitor: { parameter: 'demo.prepared_starts_per_visitor_per_day', fallback: 20 },
  platform: { parameter: 'demo.prepared_starts_per_day', fallback: 400 },
} as const

/** The two ceilings of the starts as they stand today. */
export async function startCeilings(db: Pick<Database, 'execute'>) {
  return {
    visitor: await limitOf(db, PREPARED_STARTS.visitor),
    platform: await limitOf(db, PREPARED_STARTS.platform),
  }
}

/**
 * Whose ceiling of the day the starts that make a file reached: the visitor's (`mine`), the
 * platform's (`all`), or none.
 */
export async function startsSpent(
  db: Database,
  visitor: string,
  now: Date,
): Promise<'mine' | 'all' | null> {
  // A run whose client the visitor creates (J2's adviser, J3) counts from its start, as the others.
  const today = and(
    or(isNotNull(t.journeyRun.holderId), inArray(t.journeyRun.journey, [...PREPARED])),
    gte(t.journeyRun.createdAt, parisDayStart(now)),
  )
  const ceilings = await startCeilings(db)
  const [mine] = await db
    .select({ n: count() })
    .from(t.journeyRun)
    .where(and(today, eq(t.journeyRun.visitorId, visitor)))
  if ((mine?.n ?? 0) >= ceilings.visitor) return 'mine'
  const [all] = await db.select({ n: count() }).from(t.journeyRun).where(today)
  return (all?.n ?? 0) < ceilings.platform ? null : 'all'
}

/** Whether the visitor and the platform may still start a journey that makes a file today. */
export async function startsLeft(db: Database, visitor: string, now: Date): Promise<boolean> {
  return (await startsSpent(db, visitor, now)) === null
}

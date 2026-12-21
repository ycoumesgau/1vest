import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * The unit value a request was executed at: its NAV (`nav_id`), or, for a guided journey's run
 * executed at a value entered for the demonstration (`redemption_run.demo_nav`, D3 v206), its
 * ledger line's, which was never published: `enteredBy` `'demo_nav'` shows it as an example, as
 * a value entered in BO-62 is. None before its execution.
 */
export async function executedNav(
  db: Database | Tx,
  r: { navId: string | null; operationId: string | null; runId: string | null },
): Promise<{
  date: string
  value: string
  enteredBy: string | null
  source: string | null
} | null> {
  if (r.navId) {
    const [nav] = await db
      .select({
        date: t.nav.date,
        value: t.nav.value,
        enteredBy: t.nav.enteredBy,
        source: t.nav.source,
      })
      .from(t.nav)
      .where(eq(t.nav.id, r.navId))
    return nav ?? null
  }
  if (!r.operationId || !r.runId) return null
  // Only a J5 run (`journey`), executed at a demo value, is executed without one of the fund's NAVs.
  const [line] = await db
    .select({ date: t.operation.valueDate, value: t.operation.navValue })
    .from(t.operation)
    .innerJoin(t.redemptionRun, eq(t.redemptionRun.id, r.runId))
    .where(and(eq(t.operation.id, r.operationId), eq(t.redemptionRun.journey, true)))
  if (!line?.value) return null
  return { date: line.date, value: line.value, enteredBy: 'demo_nav', source: null }
}

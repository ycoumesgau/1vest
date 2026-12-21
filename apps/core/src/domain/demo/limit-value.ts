import { sql } from 'drizzle-orm'
import type { Database } from '../db/client'

/** A cap of the demo: its key in the CMS (`demo-caps`), and the code's value. */
export type DemoLimit = { readonly parameter: string; readonly fallback: number }

/** The largest value the CMS accepts for a cap: a bound on a typo, not a policy. */
export const LIMIT_MAX = 1_000_000

/**
 * A cap of the demo as it stands: the value a builder wrote in the CMS (collection `demo-caps`,
 * `cms/collections/DemoCaps.ts`), or the code's while none is written. The caps live there, and
 * nowhere a visitor reaches (the owner, 8 December 2026; guards ADR, « Every cap is set in the CMS only »):
 * the back office is open to anyone through the administrator's persona, the CMS to the builders
 * only, and the reset, which empties schema `app`, leaves schema `cms` as it is.
 *
 * The one read of Payload's tables from the domain: a statement on `cms.demo_caps`, whose two
 * columns `key` and `value` the collection fixes. A value the CMS could not have written (not an
 * integer, negative, past `LIMIT_MAX`) is ignored for the code's.
 */
export async function limitOf(db: Pick<Database, 'execute'>, limit: DemoLimit): Promise<number> {
  const result = await db.execute<{ value: string | null }>(
    sql`SELECT "value"::text AS "value" FROM "cms"."demo_caps" WHERE "key" = ${limit.parameter}`,
  )
  const raw = result.rows[0]?.value
  const value = raw === null || raw === undefined ? Number.NaN : Number(raw)
  return Number.isInteger(value) && value >= 0 && value <= LIMIT_MAX ? value : limit.fallback
}

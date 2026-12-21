import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { DEMO_LIMITS, type DemoLimitEntry } from '../../domain/demo/limits'

type Drizzle = {
  transaction: <T>(
    run: (tx: { execute: (query: unknown) => Promise<unknown> }) => Promise<T>,
  ) => Promise<T>
}

const rowsOf = (result: unknown): Record<string, unknown>[] =>
  ((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[]

/**
 * Writes the code's caps into the collection `demo-caps`: an entry for each cap the collection
 * lacks, the code's value and description of each where they changed, and the entry of a cap the
 * code no longer has removed (its value would bound nothing). A builder's value is never touched.
 * One transaction: a run stopped midway leaves the entries as they were. Returns the keys created
 * and removed.
 */
export async function ensureDemoCaps(
  payload: Payload,
  limits: readonly DemoLimitEntry[] = DEMO_LIMITS,
): Promise<{ created: string[]; removed: string[] }> {
  const rows = limits.map((l) => ({
    key: l.parameter,
    standard: l.fallback,
    description: l.description,
  }))
  const keys = JSON.stringify(rows.map((r) => r.key))
  const drizzle = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  return drizzle.transaction(async (tx) => {
    const removed = rowsOf(
      await tx.execute(sql`
        DELETE FROM "cms"."demo_caps"
        WHERE "key" NOT IN (SELECT jsonb_array_elements_text(${keys}::jsonb))
        RETURNING "key"`),
    ).map((r) => r.key as string)
    const created = rowsOf(
      await tx.execute(sql`
        INSERT INTO "cms"."demo_caps" ("key", "standard", "description")
        SELECT v.key, v.standard, v.description
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          AS v(key text, standard numeric, description text)
        ON CONFLICT ("key") DO UPDATE
          SET "standard" = EXCLUDED."standard", "description" = EXCLUDED."description",
              "updated_at" = now()
        WHERE "cms"."demo_caps"."standard" IS DISTINCT FROM EXCLUDED."standard"
           OR "cms"."demo_caps"."description" IS DISTINCT FROM EXCLUDED."description"
        RETURNING "key", (xmax = 0) AS "inserted"`),
    )
      .filter((r) => r.inserted === true)
      .map((r) => r.key as string)
    return { created: created.sort(), removed: removed.sort() }
  })
}

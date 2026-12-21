import { sql } from 'drizzle-orm'
import type { Database } from '../db/client'

/**
 * Sets a cap of the demo as a builder does in the CMS (`cms.demo_caps`, `limit-value.ts`), for a
 * test: `null` gives the code's value back. The entry is made when the seed of the CMS has not
 * run (a test database migrates both chains, but seeds only the domain).
 */
export async function setLimit(
  db: Pick<Database, 'execute'>,
  key: string,
  value: number | null,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO "cms"."demo_caps" ("key", "standard", "value") VALUES (${key}, 0, ${value})
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value"`)
}

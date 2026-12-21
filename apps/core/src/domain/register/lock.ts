import { sql } from 'drizzle-orm'
import type { Database } from '../db/client'

/**
 * The chain's lock (migration `0008_register`, section 3): the timeline's trigger takes it on
 * each insert, and a transaction that writes the timeline takes it first, before any row lock,
 * so that two transactions never wait on each other in opposite orders. Held to the commit.
 */
export async function lockRegister(tx: Pick<Database, 'execute'>): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app.timeline_event.register'))`)
}

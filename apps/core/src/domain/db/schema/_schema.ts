import { sql } from 'drizzle-orm'
import { pgSchema, timestamp, uuid } from 'drizzle-orm/pg-core'

/** The domain owns the `app` schema; Payload owns `cms` (docs/adr/2026-11-25-data-and-migrations.md). */
export const app = pgSchema('app')

export const id = () => uuid('id').primaryKey().defaultRandom()
export const createdAt = () =>
  timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow()
export const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow()
export const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

/**
 * A row's visitor mark (`docs/adr/2026-12-07-guided-journeys.md`): the visitor of the request, as
 * the transaction holds it (`set_config('app.visitor', …, true)`, `domain/db/context.ts`); null in
 * the seed, a reset or a write without a portal. A default, so no insert site passes it, and set
 * once: a later write by another visitor does not change it.
 */
export const visitorMark = () =>
  uuid('visitor_id').default(sql`nullif(current_setting('app.visitor', true), '')::uuid`)

import { defineConfig } from 'drizzle-kit'

/**
 * The domain's migrations, schema `app` only: Payload owns schema `cms` and its own migrations
 * (data-and-migrations ADR). `generate` needs no database; `migrate` reads `DATABASE_URL`.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/domain/db/schema/index.ts',
  out: './src/domain/db/migrations',
  schemaFilter: ['app'],
  casing: 'snake_case',
  strict: true,
  // The journal lives in `app` too, as the migration script reads it.
  migrations: { schema: 'app', table: 'migrations' },
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
})

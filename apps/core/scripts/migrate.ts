/**
 * Applies both chains of committed migrations: Payload's (schema `cms`), then the domain's
 * (schema `app`), then closes both schemas. Run by the production build before `next build`
 * (stack ADR), and by hand against a local database with `--local`. Any other build (CI, a
 * branch) skips it: there is no database.
 */
import { getPayload } from 'payload'
import { Client } from 'pg'
import { closeSchema, MIGRATION_LOCK, migrateDomain, migrationMode } from '../src/domain/db/migrate'
import { adoptSchemas, openToRuntime, ownsSchemas, roleOf, rolePlan } from '../src/domain/db/roles'
import { migratorUrl, SESSION_FLAG } from '../src/domain/db/runtime'

if (migrationMode(process.env, process.argv) === 'skip') {
  console.log('migrate: skipped, not a production build (pass --local to run it here)')
  process.exit(0)
}

// Every connection this process opens without its own options (Payload's pool among them)
// waits briefly for a lock and never runs a statement past two minutes: DDL against a live
// database fails the build rather than hang it. The pg driver reads PGOPTIONS.
process.env.PGOPTIONS = '-c lock_timeout=10s -c statement_timeout=120s'

// Payload connects as this script does, as the migration role through the session pooler, not
// through the server's transaction pooler (`runtime.ts`): its config reads the flag when it is
// loaded, hence the import after it.
process.env[SESSION_FLAG] = 'migrator'
const { default: config } = await import('../src/payload.config')

// The migration role's address (data-and-migrations ADR): `MIGRATION_DATABASE_URL`, or
// `DATABASE_URL` while one role does both. `DATABASE_URL` names the server's role.
const url = migratorUrl(process.env)
const serverUrl = process.env.DATABASE_URL
if (!url || !serverUrl) {
  // Names only, never values.
  console.error('migrate: missing DATABASE_URL')
  process.exit(1)
}

// The role the server signs in as: the schemas are opened to it after each run.
const server = new Client({ connectionString: serverUrl })
await server.connect().catch((error: Error) => {
  console.error(`migrate: cannot connect as the server: ${error.message}`)
  process.exit(1)
})
const runtimeRole = await roleOf(server)
await server.end()

// One connection holds the lock for the whole run: a second build waits, then finds the work
// done. It must be a session connection (direct, or Supabase's session pooler): a transaction
// pooler would not keep the lock (data-and-migrations ADR).
const lock = new Client({ connectionString: url })
await lock.connect().catch((error: Error) => {
  // The driver's message names the host or the user, never the password.
  console.error(`migrate: cannot connect: ${error.message}`)
  process.exit(1)
})
await lock.query('SET lock_timeout = 0')
await lock.query('SET statement_timeout = 0')
await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK])
await lock.query("SET lock_timeout = '10s'")
await lock.query("SET statement_timeout = '120s'")
// Decided before any change: a refusal leaves the database as it was.
const plan = await rolePlan(lock, runtimeRole)
try {
  if (plan.startsWith('refused')) throw new Error(`migrate: ${plan}`)
  if (plan === 'adopt') {
    await adoptSchemas(lock, runtimeRole)
    console.log("migrate: the migration role took over the schemas from the server's role")
  }
  if (plan === 'one-role')
    console.log('migrate: one role migrates and serves (no MIGRATION_DATABASE_URL)')
  // Payload's first migration does not create its schema.
  await lock.query('CREATE SCHEMA IF NOT EXISTS cms')
  // Payload's migrate stops the process with exit 0 when it finds a development push (batch
  // -1) and no terminal answers its prompt: refuse that state before calling it.
  // Two queries: a missing table fails at parse time, whatever guards it in the same query.
  const journal = await lock.query(
    `SELECT to_regclass('cms.payload_migrations') IS NOT NULL AS present`,
  )
  if (journal.rows[0]?.present) {
    const pushed = await lock.query('SELECT 1 FROM cms.payload_migrations WHERE batch = -1')
    if (pushed.rowCount) throw new Error('migrate: refused: cms holds a development push')
  }

  const payload = await getPayload({ config })
  await payload.db.migrate()
  await payload.db.destroy?.()
  await migrateDomain(url, lock)
  console.log('migrate: cms and app are up to date')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  // Both schemas are closed again after every run, a failed one too (stack ADR): row-level
  // security on every table, and no privilege for PUBLIC or Supabase's API roles, whatever
  // was added or granted since. Then the server's role, when it is not the migrator, gets back exactly what it needs on both, a table added by this run
  // included (`roles.ts`). Not after a refusal: nothing changed.
  if (!plan.startsWith('refused'))
    try {
      await lock.query(closeSchema('cms'))
      await lock.query(closeSchema('app'))
      // Read again: a takeover that failed left the schemas with the server's role, and opening
      // them then would take back the owner's own privileges.
      if ((plan === 'split' || plan === 'adopt') && (await ownsSchemas(lock))) {
        await lock.query(openToRuntime('cms', runtimeRole))
        await lock.query(openToRuntime('app', runtimeRole))
      }
    } catch (error) {
      console.error(`migrate: closing failed: ${error instanceof Error ? error.message : error}`)
      process.exitCode = 1
    }
  await lock.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK])
  await lock.end()
}
process.exit(process.exitCode ?? 0)

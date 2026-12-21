import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { type MigrationMeta, readMigrationFiles } from 'drizzle-orm/migrator'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import type { Client } from 'pg'
import { connect } from './client'

export const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'migrations',
)

export const journal = { migrationsFolder, migrationsSchema: 'app', migrationsTable: 'migrations' }

/** Taken by the migration script for its whole run, so two builds never migrate at once. */
export const MIGRATION_LOCK = 4_212_026

/**
 * Whether this process applies migrations. The production build of `core` must; a local run
 * asks for it with `--local`; every other build (CI, a branch) has no database and skips.
 */
export function migrationMode(
  env: Record<string, string | undefined>,
  argv: string[],
): 'run' | 'skip' {
  if (env.VERCEL_ENV === 'production' || argv.includes('--local')) return 'run'
  return 'skip'
}

/**
 * Refuses a history the migrator would silently get wrong: drizzle compares only the time of
 * the last applied migration. Every applied row must be, in order, the same file (by hash and
 * by journal time) as the committed journal holds; the journal's times must strictly increase.
 * It covers the domain chain only: Payload's chain keeps no hash of its files.
 */
export function historyProblems(
  committed: Pick<MigrationMeta, 'hash' | 'folderMillis'>[],
  applied: { hash: string; created_at: string | number }[],
): string[] {
  const problems: string[] = []
  for (let i = 1; i < committed.length; i++) {
    const previous = committed[i - 1]
    const current = committed[i]
    if (previous && current && current.folderMillis <= previous.folderMillis) {
      problems.push(`migration ${i} is not later than migration ${i - 1} in the journal`)
    }
  }
  if (applied.length > committed.length) {
    problems.push(`${applied.length} migrations applied, only ${committed.length} committed`)
  }
  applied.forEach((row, i) => {
    const file = committed[i]
    if (!file) return
    if (file.hash !== row.hash) problems.push(`migration ${i} was edited after it was applied`)
    // drizzle records the journal time of the file it applied.
    if (Number(row.created_at) !== file.folderMillis) {
      problems.push(`migration ${i} was applied from another journal entry`)
    }
  })
  return problems
}

/** Applies the committed domain migrations in order; the journal lives in `app` too. */
export async function migrateDomain(connectionString: string, check: Client): Promise<void> {
  const exists = await check.query(`SELECT to_regclass('app.migrations') IS NOT NULL AS present`)
  const applied = exists.rows[0]?.present
    ? (await check.query('SELECT hash, created_at FROM app.migrations ORDER BY created_at, id'))
        .rows
    : []
  const problems = historyProblems(readMigrationFiles(journal), applied)
  if (problems.length > 0) throw new Error(`migrate: refused: ${problems.join('; ')}`)

  const { pool, db } = connect(connectionString, {
    // DDL against a live database: wait briefly for locks, never hang the build.
    options: '-c lock_timeout=10s -c statement_timeout=120s',
  })
  try {
    await migrate(db, journal)
  } finally {
    await pool.end()
  }
}

/** The roles a closed schema grants nothing to: everyone, and Supabase's API roles. */
const API_ROLES = `('anon', 'authenticated', 'service_role')`

/**
 * SQL that closes a schema: row-level security on every table, with no policy for anyone but
 * the server's role (`roles.ts`, opened after this), and no
 * privilege for PUBLIC or for Supabase's API roles on the schema, its relations and its
 * routines (a routine with no access list grants EXECUTE to PUBLIC). Run after every migration,
 * so a table or a grant added since is closed again. It changes only what is open: an already
 * closed schema takes no lock. Idempotent.
 */
export const closeSchema = (schema: 'cms' | 'app'): string => `
DO $$
DECLARE o record;
BEGIN
  FOR o IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = '${schema}' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE ${schema}.%I ENABLE ROW LEVEL SECURITY', o.relname);
  END LOOP;

  FOR o IN
    SELECT DISTINCT CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END AS who
      FROM pg_namespace n, aclexplode(n.nspacl) e LEFT JOIN pg_roles r ON r.oid = e.grantee
     WHERE n.nspname = '${schema}' AND (e.grantee = 0 OR r.rolname IN ${API_ROLES})
  LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA ${schema} FROM %s', o.who);
  END LOOP;

  FOR o IN
    SELECT DISTINCT c.relname, c.relkind,
           CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END AS who
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
           aclexplode(c.relacl) e LEFT JOIN pg_roles r ON r.oid = e.grantee
     WHERE n.nspname = '${schema}' AND (e.grantee = 0 OR r.rolname IN ${API_ROLES})
  LOOP
    EXECUTE format('REVOKE ALL ON %s ${schema}.%I FROM %s',
      CASE WHEN o.relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, o.relname, o.who);
  END LOOP;

  FOR o IN
    SELECT DISTINCT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
           CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END AS who
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
           aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) e
           LEFT JOIN pg_roles r ON r.oid = e.grantee
     WHERE n.nspname = '${schema}' AND (e.grantee = 0 OR r.rolname IN ${API_ROLES})
  LOOP
    EXECUTE format('REVOKE ALL ON ROUTINE ${schema}.%I(%s) FROM %s', o.proname, o.args, o.who);
  END LOOP;
END $$;`

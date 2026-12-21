import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { journal, migrationsFolder } from './migrate'
import { coreRoot, createEmptyDatabase, runMigrations, runMigrationsAsync } from './testing'

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let client: Client

const refused = async (sql: string, params: unknown[] = []) => {
  await client.query('SAVEPOINT probe')
  try {
    await client.query(sql, params)
    await client.query('RELEASE SAVEPOINT probe')
    return false
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT probe')
    // Only the guard's refusal counts; any other failure is a broken probe.
    if (/append-only/.test(String(error))) return true
    throw error
  }
}

const apiRoles = `('anon', 'authenticated', 'service_role')`

/** Every privilege PUBLIC or an API role holds on app or cms: the schemas, their tables,
 * views, sequences and functions, read from the access lists themselves (a function with no
 * list grants EXECUTE to PUBLIC). */
const apiGrants = async () =>
  (
    await client.query(
      `WITH acl AS (
         SELECT 'schema ' || n.nspname AS object, n.nspacl AS list
           FROM pg_namespace n WHERE n.nspname IN ('app', 'cms')
         UNION ALL
         SELECT c.relkind::text || ' ' || n.nspname || '.' || c.relname, c.relacl
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname IN ('app', 'cms')
         UNION ALL
         SELECT 'function ' || n.nspname || '.' || p.proname,
                coalesce(p.proacl, acldefault('f', p.proowner))
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname IN ('app', 'cms')
       )
       SELECT acl.object, coalesce(r.rolname, 'PUBLIC') AS grantee, e.privilege_type
         FROM acl, aclexplode(acl.list) e LEFT JOIN pg_roles r ON r.oid = e.grantee
        WHERE acl.list IS NOT NULL AND (e.grantee = 0 OR r.rolname IN ${apiRoles})
        ORDER BY 1, 2, 3`,
    )
  ).rows

/** What PUBLIC and the API roles can actually do on app or cms, whatever the grant path. */
const effectiveRights = async () =>
  (
    await client.query(
      `WITH r(role) AS (VALUES ('public'), ('anon'), ('authenticated'), ('service_role'))
       SELECT r.role, 'schema ' || s AS object FROM r, unnest(ARRAY['app', 'cms']) s
        WHERE has_schema_privilege(r.role, s, 'USAGE, CREATE')
       UNION ALL
       SELECT r.role, n.nspname || '.' || c.relname FROM r, pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('app', 'cms') AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND has_table_privilege(r.role, c.oid,
                'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
       UNION ALL
       SELECT r.role, n.nspname || '.' || c.relname FROM r, pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('app', 'cms') AND c.relkind = 'S'
          AND has_sequence_privilege(r.role, c.oid, 'USAGE, SELECT, UPDATE')
       UNION ALL
       SELECT r.role, n.nspname || '.' || p.proname FROM r, pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname IN ('app', 'cms') AND has_function_privilege(r.role, p.oid, 'EXECUTE')
       ORDER BY 1, 2`,
    )
  ).rows

/** The shape of schema app as the catalog holds it: columns, constraints, indexes, enums.
 * The guards (functions, triggers) and the migration journal are not part of the Drizzle
 * schema and are left out. */
const catalog = async (db: Client) => ({
  columns: (
    await db.query(
      `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default,
              character_maximum_length, numeric_precision, numeric_scale
         FROM information_schema.columns
        WHERE table_schema = 'app' AND table_name <> 'migrations' ORDER BY 1, 2`,
    )
  ).rows,
  constraints: (
    await db.query(
      `SELECT c.relname AS table, k.conname, pg_get_constraintdef(k.oid) AS definition
         FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'app' AND c.relname <> 'migrations' ORDER BY 1, 2`,
    )
  ).rows,
  indexes: (
    await db.query(
      `SELECT tablename, indexname, indexdef FROM pg_indexes
        WHERE schemaname = 'app' AND tablename <> 'migrations' ORDER BY 1, 2`,
    )
  ).rows,
  enums: (
    await db.query(
      `SELECT t.typname, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
         FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
         JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'app' GROUP BY 1 ORDER BY 1`,
    )
  ).rows,
})

/** Generates the whole schema afresh from the Drizzle source, as one migration's SQL. */
const generateFromSource = (): string => {
  const out = mkdtempSync(path.join(tmpdir(), 'source-'))
  try {
    const result = spawnSync(
      'pnpm',
      [
        'exec',
        'drizzle-kit',
        'generate',
        '--dialect=postgresql',
        '--schema=./src/domain/db/schema/index.ts',
        `--out=${path.relative(coreRoot, out)}`,
        '--casing=snake_case',
        '--name=source',
      ],
      { cwd: coreRoot, encoding: 'utf8' },
    )
    const file = readdirSync(out).find((name) => name.endsWith('.sql'))
    if (!file) throw new Error(`drizzle-kit generated nothing:\n${result.stdout}${result.stderr}`)
    return readFileSync(path.join(out, file), 'utf8')
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

/** Holds a reader on a table in an open transaction, as a live request would. */
const holdReader = async (table: string) => {
  const reader = new Client({ connectionString: database.adminUrl })
  await reader.connect()
  await reader.query('BEGIN')
  await reader.query(`SELECT 1 FROM ${table} LIMIT 1`)
  return async () => {
    await reader.query('ROLLBACK')
    await reader.end()
  }
}

const tablesWithoutSecurity = async () =>
  (
    await client.query(
      `SELECT n.nspname || '.' || c.relname AS name FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('app', 'cms') AND c.relkind = 'r' AND NOT c.relrowsecurity
        ORDER BY 1`,
    )
  ).rows.map((row) => row.name)

beforeAll(async () => {
  database = await createEmptyDatabase()
  const first = runMigrations(database.url)
  if (first.status !== 0) throw new Error(`first migration run failed:\n${first.output}`)
  // The probes need a superuser (foreign keys off for one insert); the runs are the owner's.
  client = new Client({ connectionString: database.adminUrl })
  await client.connect()
}, 180_000)

afterAll(async () => {
  await client?.end()
  await database?.drop()
})

describe('migrations', () => {
  it('replay from an empty database, and a second run changes nothing', async () => {
    const count = async () =>
      (
        await client.query(
          `SELECT n.nspname AS schema, count(*)::int AS tables FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE c.relkind = 'r' AND n.nspname IN ('app', 'cms') GROUP BY 1 ORDER BY 1`,
        )
      ).rows
    const before = await count()
    expect(before.map((row) => row.schema)).toEqual(['app', 'cms'])
    const second = runMigrations(database.url)
    expect(second.status, second.output).toBe(0)
    expect(await count()).toEqual(before)
  }, 180_000)

  it('match the Drizzle schema: generating again produces no migration', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'drift-'))
    try {
      cpSync(migrationsFolder, out, { recursive: true })
      const before = readdirSync(out).length
      const result = spawnSync(
        'pnpm',
        [
          'exec',
          'drizzle-kit',
          'generate',
          '--dialect=postgresql',
          '--schema=./src/domain/db/schema/index.ts',
          // drizzle-kit prefixes `./` to this path: give it relative to core.
          `--out=${path.relative(coreRoot, out)}`,
          '--casing=snake_case',
          '--name=drift',
        ],
        { cwd: coreRoot, encoding: 'utf8' },
      )
      const output = `${result.stdout}${result.stderr}`
      // drizzle-kit exits 0 on some failures: the message is the proof.
      expect(result.status, output).toBe(0)
      expect(output.includes('No schema changes'), output).toBe(true)
      expect(readdirSync(out).length, output).toBe(before)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 120_000)

  it('match the Drizzle schema in the database: the committed SQL builds what the source does', async () => {
    const fresh = await createEmptyDatabase()
    const other = new Client({ connectionString: fresh.migratorUrl })
    await other.connect()
    try {
      for (const statement of generateFromSource().split('--> statement-breakpoint')) {
        if (statement.trim()) await other.query(statement)
      }
      const fromSource = await catalog(other)
      // The probe sees something: an empty catalog on both sides would also be equal.
      expect(fromSource.columns.length).toBeGreaterThan(100)
      expect(await catalog(client)).toEqual(fromSource)
    } finally {
      await other.end()
      await fresh.drop()
    }
  }, 120_000)

  it('let two builds migrate at once: the second waits, then finds the work done', async () => {
    const fresh = await createEmptyDatabase()
    try {
      const runs = await Promise.all([runMigrationsAsync(fresh.url), runMigrationsAsync(fresh.url)])
      for (const run of runs) expect(run.status, run.output).toBe(0)
      const other = new Client({ connectionString: fresh.url })
      await other.connect()
      const applied = await other.query('SELECT count(*)::int AS n FROM app.migrations')
      await other.end()
      expect(applied.rows[0].n).toBe(readMigrationFiles(journal).length)
    } finally {
      await fresh.drop()
    }
  }, 240_000)
})

describe('closed by default', () => {
  it("has row-level security on every table of app and cms, with no policy but the server role's", async () => {
    expect(await tablesWithoutSecurity()).toEqual([])
    const server = new URL(database.url).username
    const policies = await client.query(
      `SELECT DISTINCT policyname, roles::text[] AS roles, permissive, qual, with_check
         FROM pg_policies WHERE schemaname IN ('app', 'cms')`,
    )
    expect(policies.rows).toEqual([
      {
        policyname: 'runtime',
        roles: [server],
        permissive: 'PERMISSIVE',
        qual: 'true',
        with_check: 'true',
      },
    ])
    // One per table: none is left without it, closed to the server.
    const without = await client.query(
      `SELECT n.nspname || '.' || c.relname AS name FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('app', 'cms') AND c.relkind = 'r'
          AND NOT EXISTS (SELECT 1 FROM pg_policies p
                           WHERE p.schemaname = n.nspname AND p.tablename = c.relname)`,
    )
    expect(without.rows).toEqual([])
  })

  it('gives neither PUBLIC nor the Supabase API roles any privilege on app or cms', async () => {
    expect(await apiGrants()).toEqual([])
    expect(await effectiveRights()).toEqual([])
  })

  it('closes again on the next run whatever was opened since', async () => {
    await client.query('GRANT USAGE ON SCHEMA app, cms TO anon')
    await client.query('GRANT SELECT ON ALL TABLES IN SCHEMA app TO anon, authenticated')
    await client.query('GRANT USAGE ON ALL SEQUENCES IN SCHEMA cms TO service_role')
    await client.query('GRANT EXECUTE ON FUNCTION app.refuse_change() TO authenticated')
    await client.query('GRANT USAGE ON SCHEMA app TO PUBLIC')
    await client.query('GRANT SELECT ON app.nav TO PUBLIC')
    await client.query('GRANT EXECUTE ON FUNCTION app.refuse_truncate() TO PUBLIC')
    await client.query('ALTER TABLE app.fund DISABLE ROW LEVEL SECURITY')
    await client.query('ALTER TABLE cms.builders DISABLE ROW LEVEL SECURITY')
    // The probe itself is seen: the check would catch what it is about to close.
    const grants = await apiGrants()
    expect(grants.some((g) => g.grantee === 'PUBLIC' && g.object === 'r app.nav')).toBe(true)
    expect((await effectiveRights()).some((r) => r.role === 'public')).toBe(true)
    expect(await tablesWithoutSecurity()).toEqual(['app.fund', 'cms.builders'])

    const run = runMigrations(database.url)
    expect(run.status, run.output).toBe(0)
    expect(await apiGrants()).toEqual([])
    expect(await effectiveRights()).toEqual([])
    expect(await tablesWithoutSecurity()).toEqual([])
  }, 180_000)

  it('takes no lock when nothing is open: a reader held during a run does not stop it', async () => {
    const release = await holdReader('app.fund')
    try {
      const run = await runMigrationsAsync(database.url)
      expect(run.status, run.output).toBe(0)
    } finally {
      await release()
    }
  }, 180_000)

  it('fails within seconds, never hangs, when what it must close is locked', async () => {
    await client.query('ALTER TABLE app.fund DISABLE ROW LEVEL SECURITY')
    const release = await holdReader('app.fund')
    try {
      const run = await runMigrationsAsync(database.url)
      expect(run.status, run.output).toBe(1)
      expect(run.output.includes('lock timeout'), run.output).toBe(true)
      expect(run.seconds).toBeLessThan(90)
    } finally {
      await release()
    }
    const again = runMigrations(database.url)
    expect(again.status, again.output).toBe(0)
    expect(await tablesWithoutSecurity()).toEqual([])
  }, 240_000)
})

describe('refused histories', () => {
  it('refuses to migrate when an applied domain migration was edited since', async () => {
    const { rows } = await client.query('SELECT id, hash FROM app.migrations ORDER BY id LIMIT 1')
    const applied = rows[0]
    await client.query('UPDATE app.migrations SET hash = $1 WHERE id = $2', ['edited', applied.id])
    try {
      const run = runMigrations(database.url)
      expect(run.status, run.output).toBe(1)
      expect(run.output.includes('migration 0 was edited after it was applied'), run.output).toBe(
        true,
      )
    } finally {
      await client.query('UPDATE app.migrations SET hash = $1 WHERE id = $2', [
        applied.hash,
        applied.id,
      ])
    }
  }, 180_000)

  it('refuses to migrate a cms that holds a development push', async () => {
    await client.query(`INSERT INTO cms.payload_migrations (name, batch) VALUES ('dev', -1)`)
    try {
      const run = runMigrations(database.url)
      expect(run.status, run.output).toBe(1)
      expect(run.output.includes('cms holds a development push'), run.output).toBe(true)
    } finally {
      await client.query(`DELETE FROM cms.payload_migrations WHERE batch = -1`)
    }
  }, 180_000)
})

describe('append-only rows', () => {
  beforeAll(async () => {
    await client.query('BEGIN')
  })
  afterAll(async () => {
    await client.query('ROLLBACK')
  })

  it('refuses update and delete of a timeline event', async () => {
    const { rows } = await client.query(
      `INSERT INTO app.timeline_event (subject_type, subject_id, source, action)
       VALUES ('subscription', gen_random_uuid(), 'system', 'probe') RETURNING id`,
    )
    const id = rows[0].id
    expect(await refused(`UPDATE app.timeline_event SET action = 'x' WHERE id = $1`, [id])).toBe(
      true,
    )
    expect(await refused('DELETE FROM app.timeline_event WHERE id = $1', [id])).toBe(true)
  })

  it('refuses update and delete of a signature', async () => {
    // The probe has no subscription to point at: foreign keys are off for this insert only.
    await client.query(`SET LOCAL session_replication_role = replica`)
    const { rows } = await client.query(
      `INSERT INTO app.signature (subject, method, document_fingerprint, signed_at, subscription_id)
       VALUES ('probe', 'email_code', 'sha256:0', now(), gen_random_uuid()) RETURNING id`,
    )
    await client.query(`SET LOCAL session_replication_role = origin`)
    const id = rows[0].id
    expect(await refused(`UPDATE app.signature SET subject = 'x' WHERE id = $1`, [id])).toBe(true)
    expect(await refused('DELETE FROM app.signature WHERE id = $1', [id])).toBe(true)
  })

  it('lets a pending outbox message change, and refuses any change once sent', async () => {
    const { rows } = await client.query(
      `INSERT INTO app.outbox_message (channel, recipient_address, template, sending_app)
       VALUES ('email', 'persona+probe@example.test', 'probe', 'investor') RETURNING id`,
    )
    const id = rows[0].id
    expect(await refused(`UPDATE app.outbox_message SET attempts = 1 WHERE id = $1`, [id])).toBe(
      false,
    )
    expect(await refused(`UPDATE app.outbox_message SET status = 'sent' WHERE id = $1`, [id])).toBe(
      false,
    )
    expect(await refused(`UPDATE app.outbox_message SET attempts = 2 WHERE id = $1`, [id])).toBe(
      true,
    )
    expect(await refused('DELETE FROM app.outbox_message WHERE id = $1', [id])).toBe(true)
  })

  it('refuses TRUNCATE of every append-only table outside a demo reset', async () => {
    for (const table of [
      'timeline_event',
      'signature',
      'outbox_message',
      'distribution_attribution',
      'quality_attestation',
      'beneficial_owner_decision',
    ]) {
      expect(await refused(`TRUNCATE app.${table} CASCADE`), table).toBe(true)
    }
  })

  it('lets the demo reset empty them once it says so', async () => {
    await client.query(`SET LOCAL app.reset = 'on'`)
    expect(
      await refused('TRUNCATE app.timeline_event, app.signature, app.outbox_message CASCADE'),
    ).toBe(false)
    await client.query(`SET LOCAL app.reset = 'off'`)
  })
})

describe('the English of a holding’s activity (0036, #533)', () => {
  beforeAll(async () => {
    await client.query('BEGIN')
    // The probes have no fund to point at: foreign keys are off for this transaction only.
    await client.query(`SET LOCAL session_replication_role = replica`)
  })
  afterAll(async () => {
    await client.query('ROLLBACK')
  })

  /** The check's refusal, or none: any other failure is a broken probe. */
  const checked = async (activity: string | null, byHand: boolean) => {
    await client.query('SAVEPOINT probe')
    try {
      await client.query(
        `INSERT INTO app.fund_holding (fund_id, name, as_of, activity, activity_en_by_hand)
         VALUES (gen_random_uuid(), 'Probe', '2026-06-30', $1::jsonb, $2)`,
        [activity, byHand],
      )
      await client.query('RELEASE SAVEPOINT probe')
      return false
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT probe')
      if ((error as { constraint?: string }).constraint === 'fund_holding_activity') return true
      throw error
    }
  }

  it('lets the English wait for the machine, never for a person', async () => {
    expect(await checked('{"fr":"Logiciels"}', false)).toBe(false)
    expect(await checked('{"fr":"Logiciels","en":"Software"}', true)).toBe(false)
    expect(await checked('{"fr":"Logiciels"}', true)).toBe(true)
    expect(await checked(null, true)).toBe(true)
    expect(await checked('{"fr":"Logiciels","en":" "}', false)).toBe(true)
  })
})

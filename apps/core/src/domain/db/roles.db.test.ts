import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEmptyDatabase, runMigrations } from './testing'

/**
 * The server's role against the migration role (issue #8, `roles.ts`): what the role `core`
 * runs as may do on `app` and `cms`, what it may not, and how a database where it still owns
 * the schemas is taken over without a moment where it cannot read.
 */

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let server: Client
let admin: Client

/** The refusal a statement meets as the server, or null when it runs. */
const refusal = async (client: Client, sql: string): Promise<string | null> => {
  await client.query('BEGIN')
  try {
    await client.query(sql)
    return null
  } catch (error) {
    return String((error as { code?: string }).code ?? error)
  } finally {
    await client.query('ROLLBACK')
  }
}

const owners = async (client: Client) =>
  (
    await client.query(
      `SELECT DISTINCT pg_get_userbyid(c.relowner) AS owner FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('app', 'cms')
       UNION
       SELECT DISTINCT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname IN ('app', 'cms')`,
    )
  ).rows.map((row) => row.owner)

const role = (url: string) => new URL(url).username

beforeAll(async () => {
  database = await createEmptyDatabase()
  const run = runMigrations(database.url)
  if (run.status !== 0) throw new Error(`migration failed:\n${run.output}`)
  server = new Client({ connectionString: database.url })
  await server.connect()
  admin = new Client({ connectionString: database.adminUrl })
  await admin.connect()
}, 180_000)

afterAll(async () => {
  await server?.end()
  await admin?.end()
  await database?.drop()
})

describe("the server's role", () => {
  it('owns nothing in app or cms: the migration role does', async () => {
    expect(await owners(admin)).toEqual([role(database.migratorUrl)])
  })

  it('reads and writes rows, and calls the routines', async () => {
    expect(
      await refusal(
        server,
        `INSERT INTO app.parameter (key, value, updated_at) VALUES ('probe', '1'::jsonb, now())`,
      ),
    ).toBeNull()
    expect(await refusal(server, `UPDATE app.parameter SET value = '2'::jsonb`)).toBeNull()
    expect(await refusal(server, 'DELETE FROM app.parameter')).toBeNull()
    expect(await refusal(server, 'SELECT count(*) FROM cms.builders')).toBeNull()
    expect(await refusal(server, 'SELECT count(*) FROM app.migrations')).toBeNull()
  })

  it.each([
    ['alter a table', 'ALTER TABLE app.fund ADD COLUMN probe int'],
    ['disable a trigger', 'ALTER TABLE app.timeline_event DISABLE TRIGGER ALL'],
    ['disable row-level security', 'ALTER TABLE app.fund DISABLE ROW LEVEL SECURITY'],
    ['drop a table', 'DROP TABLE app.nav'],
    ['drop a policy', 'DROP POLICY runtime ON app.fund'],
    ['create a table', 'CREATE TABLE app.probe (id int)'],
    ['truncate a table', 'TRUNCATE app.nav'],
    ['truncate the register archive', 'TRUNCATE app.register_archive'],
    ['write the domain journal', 'DELETE FROM app.migrations'],
    ["write Payload's journal", 'DELETE FROM cms.payload_migrations'],
  ])('may not %s', async (_, sql) => {
    // 42501: insufficient privilege; 42P01 / 42704 never: the object exists.
    expect(await refusal(server, sql)).toBe('42501')
  })

  it('grants nothing to another role', async () => {
    // Postgres only warns when a role without the grant option grants: the proof is the result.
    await server.query('BEGIN')
    try {
      await server.query('GRANT SELECT ON app.fund TO anon')
      const { rows } = await server.query(
        `SELECT has_table_privilege('anon', 'app.fund', 'SELECT') AS granted`,
      )
      expect(rows[0].granted).toBe(false)
    } finally {
      await server.query('ROLLBACK')
    }
  })

  it('meets row-level security: without its policy, a table shows it no row', async () => {
    const before = await server.query('SELECT count(*)::int AS n FROM cms.payload_migrations')
    expect(before.rows[0].n).toBeGreaterThan(0)
    await admin.query('DROP POLICY runtime ON cms.payload_migrations')
    const after = await server.query('SELECT count(*)::int AS n FROM cms.payload_migrations')
    expect(after.rows[0].n).toBe(0)
    // The next run gives it back.
    const run = runMigrations(database.url)
    expect(run.status, run.output).toBe(0)
    const again = await server.query('SELECT count(*)::int AS n FROM cms.payload_migrations')
    expect(again.rows[0].n).toBe(before.rows[0].n)
  }, 180_000)

  it('loses on the next run any privilege it was given beyond its own', async () => {
    const who = role(database.url)
    await admin.query(`GRANT TRUNCATE ON app.nav TO ${who}`)
    await admin.query(`GRANT REFERENCES, TRIGGER ON app.fund TO ${who}`)
    await admin.query(`GRANT INSERT ON app.migrations TO ${who}`)
    await admin.query(`GRANT CREATE ON SCHEMA app TO ${who}`)
    const holds = async () =>
      (
        await admin.query(
          `SELECT has_table_privilege($1, 'app.nav', 'TRUNCATE')
                  OR has_table_privilege($1, 'app.fund', 'REFERENCES')
                  OR has_table_privilege($1, 'app.fund', 'TRIGGER')
                  OR has_table_privilege($1, 'app.migrations', 'INSERT')
                  OR has_schema_privilege($1, 'app', 'CREATE') AS any`,
          [who],
        )
      ).rows[0].any
    expect(await holds()).toBe(true)
    const run = runMigrations(database.url)
    expect(run.status, run.output).toBe(0)
    expect(await holds()).toBe(false)
    expect(await refusal(server, 'TRUNCATE app.nav')).toBe('42501')
    expect(
      await refusal(server, `INSERT INTO app.migrations (hash, created_at) VALUES ('x', 1)`),
    ).toBe('42501')
    expect(await refusal(server, 'CREATE TABLE app.probe (id int)')).toBe('42501')
  }, 180_000)

  it('loses another policy, a changed one, and setval on a sequence on the next run', async () => {
    const who = role(database.url)
    await admin.query(`CREATE POLICY probe ON app.nav TO ${who} USING (true)`)
    await admin.query('DROP POLICY runtime ON app.fund')
    await admin.query(`CREATE POLICY runtime ON app.fund AS RESTRICTIVE TO ${who} USING (false)`)
    const { rows: sequences } = await admin.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'app' AND c.relkind = 'S' LIMIT 1`,
    )
    const sequence = `app.${sequences[0].relname}`
    await admin.query(`GRANT UPDATE ON SEQUENCE ${sequence} TO ${who}`)
    const run = runMigrations(database.url)
    expect(run.status, run.output).toBe(0)
    const { rows } = await admin.query(
      `SELECT tablename, policyname, permissive, qual FROM pg_policies
        WHERE schemaname = 'app' AND tablename IN ('nav', 'fund') ORDER BY 1, 2`,
    )
    expect(rows).toEqual([
      { tablename: 'fund', policyname: 'runtime', permissive: 'PERMISSIVE', qual: 'true' },
      { tablename: 'nav', policyname: 'runtime', permissive: 'PERMISSIVE', qual: 'true' },
    ])
    expect(await refusal(server, `SELECT setval('${sequence}', 1)`)).toBe('42501')
    expect(await refusal(server, `SELECT nextval('${sequence}')`)).toBeNull()
  }, 180_000)

  it('finds one routine that runs as its owner, the reset: the server may call every routine', async () => {
    const { rows } = await admin.query(
      `SELECT p.oid::regprocedure::text AS name FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname IN ('app', 'cms') AND p.prosecdef`,
    )
    expect(rows).toEqual([{ name: 'app.reset_truncate()' }])
  })

  it('runs the reset as the owner, with a fixed search path, and no one else may call it', async () => {
    const { rows } = await admin.query(
      `SELECT p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('public', p.oid, 'EXECUTE') AS everyone,
              has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
         FROM pg_proc p WHERE p.oid = 'app.reset_truncate()'::regprocedure`,
    )
    expect(rows).toEqual([
      {
        prosecdef: true,
        proconfig: ['search_path=pg_catalog, pg_temp'],
        owner: role(database.migratorUrl),
        everyone: false,
        anon: false,
      },
    ])
  })

  it("empties the reset's tables only through app.reset_truncate(), inside a reset", async () => {
    expect(await refusal(server, 'SELECT app.reset_truncate()')).toBe('P0001')
    await server.query('BEGIN')
    try {
      await server.query(`SET LOCAL app.reset = 'on'`)
      await server.query('SELECT app.reset_truncate()')
      const funds = await server.query('SELECT count(*)::int AS n FROM app.fund')
      expect(funds.rows[0].n).toBe(0)
      // The journal is kept.
      const journal = await server.query('SELECT count(*)::int AS n FROM app.migrations')
      expect(journal.rows[0].n).toBeGreaterThan(0)
    } finally {
      await server.query('ROLLBACK')
    }
  })
})

describe('taking the schemas over from the server', () => {
  it('refuses to migrate as the server once it no longer owns the schemas', async () => {
    const run = runMigrations(database.url, { MIGRATION_DATABASE_URL: '' })
    expect(run.status, run.output).toBe(1)
    expect(run.output.includes('set MIGRATION_DATABASE_URL'), run.output).toBe(true)
    expect(await owners(admin)).toEqual([role(database.migratorUrl)])
  }, 180_000)

  it('takes them over in one run when the server owned them, its rows kept and readable', async () => {
    const fresh = await createEmptyDatabase()
    const freshAdmin = new Client({ connectionString: fresh.adminUrl })
    await freshAdmin.connect()
    const freshServer = new Client({ connectionString: fresh.url })
    try {
      const who = role(fresh.url)
      const migrator = role(fresh.migratorUrl)
      // Production before the split: the server's role migrates and owns everything.
      await freshAdmin.query(
        `GRANT CREATE ON DATABASE ${new URL(fresh.adminUrl).pathname.slice(1)} TO ${who}`,
      )
      const single = runMigrations(fresh.url, { MIGRATION_DATABASE_URL: '' })
      expect(single.status, single.output).toBe(0)
      expect(single.output.includes('one role migrates and serves'), single.output).toBe(true)
      expect(await owners(freshAdmin)).toEqual([who])
      await freshServer.connect()
      await freshServer.query(
        `INSERT INTO app.parameter (key, value, updated_at) VALUES ('kept', '1'::jsonb, now())`,
      )

      // Without membership in the server's role, the migration role is refused, nothing moved.
      const refused = runMigrations(fresh.url)
      expect(refused.status, refused.output).toBe(1)
      expect(refused.output.includes('not a member'), refused.output).toBe(true)
      expect(await owners(freshAdmin)).toEqual([who])

      // The owner's step: the migration role becomes a member of the server's.
      await freshAdmin.query(`GRANT ${who} TO ${migrator}`)

      // A takeover that fails (here a live request holds a sequence past the lock timeout)
      // changes nothing: the server's role keeps everything it owned, its reset included.
      const busy = new Client({ connectionString: fresh.url })
      await busy.connect()
      try {
        const { rows: seq } = await freshAdmin.query(
          `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'app' AND c.relkind = 'S' LIMIT 1`,
        )
        await busy.query('BEGIN')
        await busy.query(`SELECT nextval('app.${seq[0].relname}')`)
        const failed = runMigrations(fresh.url)
        expect(failed.status, failed.output).toBe(1)
        expect(failed.output.includes('lock timeout'), failed.output).toBe(true)
      } finally {
        await busy.query('ROLLBACK').catch(() => {})
        await busy.end()
      }
      expect(await owners(freshAdmin)).toEqual([who])
      const { rows: kept0 } = await freshAdmin.query(
        `SELECT has_table_privilege($1, 'app.fund', 'TRUNCATE')
            AND has_table_privilege($1, 'app.migrations', 'INSERT') AS whole`,
        [who],
      )
      expect(kept0[0].whole).toBe(true)

      // A takeover that fails after REASSIGN (a table of app another role owns makes the
      // opening fail) is rolled back whole: the server's role still owns and reads everything.
      await freshAdmin.query('CREATE TABLE app.zz_other (id int)')
      await freshAdmin.query('ALTER TABLE app.zz_other OWNER TO anon')
      const half = runMigrations(fresh.url)
      expect(half.status, half.output).toBe(1)
      expect(await owners(freshAdmin)).toEqual(expect.arrayContaining([who]))
      expect(await refusal(freshServer, 'SELECT count(*) FROM app.fund')).toBeNull()
      await freshAdmin.query('DROP TABLE app.zz_other')
      expect(await owners(freshAdmin)).toEqual([who])

      const adopted = runMigrations(fresh.url)
      expect(adopted.status, adopted.output).toBe(0)
      expect(adopted.output.includes('took over the schemas'), adopted.output).toBe(true)
      expect(await owners(freshAdmin)).toEqual([migrator])
      const kept = await freshServer.query(`SELECT key FROM app.parameter WHERE key = 'kept'`)
      expect(kept.rows).toEqual([{ key: 'kept' }])
      expect(await refusal(freshServer, 'ALTER TABLE app.fund ADD COLUMN probe int')).toBe('42501')
    } finally {
      await freshServer.end().catch(() => {})
      await freshAdmin.end()
      await fresh.drop()
    }
  }, 300_000)
})

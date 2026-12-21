import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from 'pg'

const coreRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * The server the database tests may create databases on: a local or CI Postgres, never the
 * demo's. Read from `TEST_DATABASE_URL`; the tests refuse to run without it.
 */
export const testServerUrl = (): string => {
  const url = process.env.TEST_DATABASE_URL
  if (!url) throw new Error('TEST_DATABASE_URL is not set: the database tests need a Postgres')
  if (/supabase\.(co|com)/.test(url)) throw new Error('TEST_DATABASE_URL must not be Supabase')
  return url
}

const withDatabase = (url: string, name: string) => {
  const parsed = new URL(url)
  parsed.pathname = `/${name}`
  return parsed.toString()
}

const admin = async <T>(run: (client: Client) => Promise<T>): Promise<T> => {
  const client = new Client({ connectionString: testServerUrl() })
  await client.connect()
  try {
    return await run(client)
  } finally {
    await client.end()
  }
}

/** The migration role's address for each server address `createEmptyDatabase` gave out. */
const migrators = new Map<string, string>()

/**
 * Creates an empty database for a migration role of its own that is not a superuser and holds
 * CREATE on it, as the demo's database is on Supabase, with Supabase's API roles present and
 * granted by default on what that role creates; and a second plain role for the server, which owns nothing (roles ADR,
 * `roles.ts`). `url` connects as the server's role, as `core` does at run time; `migratorUrl`
 * as the owner, as the build's migrations do; `adminUrl` as the server's superuser, for the
 * probes that need one. `runMigrations(url)` migrates as the owner and opens the schemas to the
 * server's role.
 */
export async function createEmptyDatabase(): Promise<{
  url: string
  migratorUrl: string
  adminUrl: string
  drop: () => Promise<void>
}> {
  const id = randomUUID().replaceAll('-', '')
  const name = `onevest_test_${id}`
  const owner = `onevest_owner_${id}`
  const server = `onevest_server_${id}`
  const keeper = `onevest_database_${id}`
  const password = randomBytes(18).toString('hex')
  await admin(async (client) => {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await client.query(
        // Two test files starting at once on a fresh cluster race here: the loser gets
        // `unique_violation` on pg_authid, not `duplicate_object` (#231).
        `DO $$ BEGIN CREATE ROLE ${role} NOLOGIN; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
      )
    }
    await client.query(`CREATE ROLE ${owner} LOGIN PASSWORD '${password}'`)
    await client.query(`CREATE ROLE ${server} LOGIN PASSWORD '${password}'`)
    // As on Supabase, the database belongs to a third role (there, `postgres`): the migration
    // role holds CREATE on it by grant, the server's role does not.
    await client.query(`CREATE ROLE ${keeper} NOLOGIN`)
    await client.query(`CREATE DATABASE ${name} OWNER ${keeper}`)
    await client.query(`GRANT CREATE ON DATABASE ${name} TO ${owner}`)
  })
  const adminUrl = withDatabase(testServerUrl(), name)
  const as = (role: string) => {
    const parsed = new URL(adminUrl)
    parsed.username = role
    parsed.password = password
    return parsed.toString()
  }
  const migratorUrl = as(owner)
  const url = as(server)
  migrators.set(url, migratorUrl)
  // Supabase grants its API roles on new objects; do the same for what the owner creates.
  const client = new Client({ connectionString: adminUrl })
  await client.connect()
  for (const kind of ['TABLES', 'SEQUENCES', 'FUNCTIONS']) {
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} GRANT ALL ON ${kind} TO anon, authenticated, service_role`,
    )
  }
  await client.end()
  return {
    url,
    migratorUrl,
    adminUrl,
    drop: () =>
      admin(async (c) => {
        // A pool's `end()` resolves before its sockets close; a session cut by FORCE would
        // then raise an error no listener catches. Wait for them to close first (2 s at most).
        for (let i = 0; i < 40; i++) {
          const { rows } = await c.query(
            'SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1',
            [name],
          )
          if (rows[0]?.n === 0) break
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        await c.query(`DROP DATABASE ${name} WITH (FORCE)`)
        await c.query(`DROP ROLE ${server}`)
        await c.query(`DROP ROLE ${owner}`)
        await c.query(`DROP ROLE ${keeper}`)
        migrators.delete(url)
      }),
  }
}

const migrationArgs = ['exec', 'tsx', 'scripts/migrate.ts', '--local']
const migrationEnv = (url: string, extra: Record<string, string> = {}) => ({
  ...process.env,
  ...extra,
  DATABASE_URL: url,
  // The migration role of a database `createEmptyDatabase` made; any other address migrates as
  // itself, one role doing both.
  MIGRATION_DATABASE_URL: extra.MIGRATION_DATABASE_URL ?? migrators.get(url) ?? '',
  PAYLOAD_SECRET: 'test-only',
})

/** Runs the real migration script, as the production build does. */
export function runMigrations(
  url: string,
  /** `MIGRATION_DATABASE_URL: ''` migrates as `url` itself, one role doing both. */
  env: Record<string, string> = {},
): { status: number | null; output: string } {
  const result = spawnSync('pnpm', migrationArgs, {
    cwd: coreRoot,
    env: migrationEnv(url, env),
    encoding: 'utf8',
    // No terminal, as in a build: a prompt must fail the run, never wait for an answer.
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 150_000,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

/** The same run, without blocking: for runs that must overlap, or wait on a lock the test holds. */
export function runMigrationsAsync(
  url: string,
): Promise<{ status: number | null; output: string; seconds: number }> {
  const started = Date.now()
  return new Promise((resolve) => {
    const child = spawn('pnpm', migrationArgs, {
      cwd: coreRoot,
      env: migrationEnv(url),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 150_000,
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    child.on('close', (status) =>
      resolve({ status, output, seconds: (Date.now() - started) / 1000 }),
    )
  })
}

export { coreRoot }

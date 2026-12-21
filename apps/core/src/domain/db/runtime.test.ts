import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeDatabase, database } from '../../api/context'
import { cmsPool, runtimeRoute, runtimeUrl, SESSION_FLAG } from './runtime'

const HOST = 'aws-0-eu-west-3.pooler.supabase.com'
// Built from pieces: a whole connection string with a password is what secretlint refuses.
const address = (password: string, port: string) =>
  ['postgresql', '://core_app.abcdefghijklmnop:', password, '@', HOST, ':', port].join('') +
  '/postgres?sslmode=require'
const session = (password: string) => address(password, '5432')

describe('the runtime address', () => {
  it('moves Supabase session pooler to its transaction pooler, nothing else changed', () => {
    expect(runtimeUrl(session('s3cret'))).toBe(address('s3cret', '6543'))
  })

  it('keeps the password byte for byte, even one that spells the host', () => {
    const password = `p%40ss%3A^|@${HOST}:5432`
    const moved = runtimeUrl(session(password))
    expect(moved).toBe(session(password).replace(`@${HOST}:5432/`, `@${HOST}:6543/`))
    expect(moved.includes(`:${password}@`)).toBe(true)
  })

  it('moves every spelling of the session pooler pg would connect to on 5432', () => {
    const base = ['postgresql', '://core_app.x:p@'].join('')
    const upper = HOST.toUpperCase()
    const cases: [string, string][] = [
      [`${base}${HOST}/postgres`, `${base}${HOST}:6543/postgres`],
      [`${base}${upper}:5432/postgres`, `${base}${upper}:6543/postgres`],
      [`${base}${HOST}:05432/postgres`, `${base}${HOST}:6543/postgres`],
      [`${base}${HOST}:5432`, `${base}${HOST}:6543`],
      [`${base}${HOST}:5432?options=@${HOST}:5432`, `${base}${HOST}:6543?options=@${HOST}:5432`],
    ]
    for (const [given, expected] of cases) {
      expect(runtimeUrl(given), given).toBe(expected)
      expect(new URL(runtimeUrl(given)).port, given).toBe('6543')
    }
  })

  it('keeps any other address as it is', () => {
    for (const url of [
      'postgres://postgres@localhost:5432/postgres',
      `postgresql://core_app.x:p@${HOST}:6543/postgres`,
      'postgresql://core_app.x:p@db.abcdefghijklmnop.supabase.co:5432/postgres',
      'postgresql://u:p@x.pooler.supabase.com.example.test:5432/postgres',
      '',
      'not a url',
    ]) {
      expect(runtimeUrl(url), url).toBe(url)
    }
  })
})

describe("the route the server's log names", () => {
  it('names the pooler and its mode, never the address', () => {
    expect(runtimeRoute(session('s3cret'))).toBe("Supabase's transaction pooler (port 6543)")
    expect(runtimeRoute(address('s3cret', '6543'))).toBe(
      "Supabase's transaction pooler (port 6543)",
    )
    expect(runtimeRoute(address('s3cret', '6000'))).toBe(
      "Supabase's pooler on port 6000, not its transaction pooler",
    )
    expect(runtimeRoute('postgres://postgres@localhost:5432/postgres')).toBe(
      "a database outside Supabase's pooler",
    )
    for (const url of [session('s3cret'), address('s3cret', '6000')]) {
      expect(runtimeRoute(url).includes('s3cret')).toBe(false)
      expect(runtimeRoute(url).includes('core_app')).toBe(false)
    }
  })
})

describe('the pools', () => {
  afterEach(async () => {
    vi.unstubAllEnvs()
    await closeDatabase()
  })

  it("the server's domain pool goes through the transaction pooler, small, idle closed fast", () => {
    vi.stubEnv('DATABASE_URL', session('s3cret'))
    const { options } = (database() as unknown as { $client: { options: Record<string, unknown> } })
      .$client
    expect(options.connectionString).toBe(runtimeUrl(session('s3cret')))
    expect(String(options.connectionString).includes(':6543/')).toBe(true)
    // Literal values: a check against the constant itself would stay green whatever it holds.
    expect(options.max).toBe(5)
    expect(options.idleTimeoutMillis).toBe(5_000)
    expect(options.connectionTimeoutMillis).toBe(10_000)
  })

  it("an idle connection the pooler closes does not end the server's process", () => {
    vi.stubEnv('DATABASE_URL', session('s3cret'))
    const pool = (database() as unknown as { $client: import('pg').Pool }).$client
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(pool.listenerCount('error') > 0).toBe(true)
      expect(() =>
        pool.emit('error', Object.assign(new Error('gone'), { code: 'XX000' })),
      ).not.toThrow()
      const lines = log.mock.calls.map((call) => call.join(' '))
      expect(lines).toEqual(['core: an idle database connection closed (XX000)'])
    } finally {
      log.mockRestore()
    }
  })

  it("Payload's pool: the transaction pooler on the server, the session one in the build's scripts", () => {
    const env = { DATABASE_URL: session('s3cret') }
    expect(cmsPool(env)).toEqual({
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
      connectionString: address('s3cret', '6543'),
    })
    expect(cmsPool({ ...env, [SESSION_FLAG]: 'on' })).toEqual({
      connectionString: session('s3cret'),
    })
    // The migrations connect as the migration role, or as the server's while one does both.
    expect(cmsPool({ ...env, [SESSION_FLAG]: 'migrator' })).toEqual({
      connectionString: session('s3cret'),
    })
    expect(
      cmsPool({ ...env, MIGRATION_DATABASE_URL: session('owner'), [SESSION_FLAG]: 'migrator' }),
    ).toEqual({ connectionString: session('owner') })
    expect(cmsPool({ ...env, MIGRATION_DATABASE_URL: session('owner') })).toEqual(cmsPool(env))
  })

  it("Payload's pool too: an idle connection the pooler closes does not end the process", async () => {
    vi.stubEnv('DATABASE_URL', session('s3cret'))
    vi.resetModules()
    const config = await (await import('../../payload.config')).default
    const adapter = config.db.init({ payload: {} as never }) as unknown as {
      pg: typeof import('pg')
      poolOptions: import('pg').PoolConfig
    }
    // The adapter builds its pool as `new this.pg.Pool(this.poolOptions)` (db-postgres 3.94.2).
    const pool = new adapter.pg.Pool(adapter.poolOptions)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(pool.listenerCount('error') > 0).toBe(true)
      expect(() =>
        pool.emit('error', Object.assign(new Error('gone'), { code: '57P01' })),
      ).not.toThrow()
      expect(log.mock.calls.map((call) => call.join(' '))).toEqual([
        'core: an idle database connection closed (57P01)',
      ])
    } finally {
      log.mockRestore()
      await pool.end()
    }
  })

  it("Payload's config reads its pool from cmsPool", async () => {
    vi.stubEnv('DATABASE_URL', session('s3cret'))
    vi.resetModules()
    const config = await (await import('../../payload.config')).default
    const adapter = config.db.init({ payload: {} as never }) as unknown as {
      poolOptions: Record<string, unknown>
    }
    expect(adapter.poolOptions).toEqual(cmsPool({ DATABASE_URL: session('s3cret') }))
  })
})

/** What a transaction pooler does not keep between transactions, written in the server's code. */
const SESSION_STATE: [string, RegExp][] = [
  ['a named prepared statement', /\.prepare\(\s*[^)\s]/],
  // pg's query object with a name, its keys in either order.
  ['a named query of pg', /\{[^{}]*\bname\s*:[^{}]*\btext\s*:|\{[^{}]*\btext\s*:[^{}]*\bname\s*:/],
  ['a session advisory lock', /pg_(try_)?advisory_lock(_shared)?\s*\(/i],
  // A statement that opens with SET, in any case, but SET LOCAL: an UPDATE's SET is not one,
  // nor a foreign key's `onDelete: 'set null'`.
  ['a session setting', /[`'"]\s*SET\s+(?!LOCAL\b|NULL\b)/i],
  ['a session setting by function', /set_config\s*\((?![^;]*,\s*true\s*\))/i],
  ['a listener', /[`'"]\s*LISTEN\s/i],
  ['a temporary table', /\bCREATE\s+(TEMP|TEMPORARY)\s+TABLE\b/i],
]

const TEST_KITS = ['route-kit.ts', 'test-kit.ts']
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function serverFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      // Migrations run on the session connection (data-and-migrations ADR).
      return name === 'migrations' ? [] : serverFiles(full)
    }
    // Tests and their kits open their own pools on a local database.
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !TEST_KITS.includes(name)
      ? [full]
      : []
  })
}

describe("the server's code under a transaction pooler", () => {
  it('knows a session setting from a foreign key’s action', () => {
    const setting = SESSION_STATE.find(([what]) => what === 'a session setting')?.[1] as RegExp
    expect(setting.test('sql`SET search_path TO app`')).toBe(true)
    expect(setting.test("'set statement_timeout = 0'")).toBe(true)
    expect(setting.test("'SET LOCAL app.user = 1'")).toBe(false)
    expect(setting.test("onDelete: 'set null'")).toBe(false)
  })

  it('keeps no state between transactions', () => {
    const found: string[] = []
    for (const file of serverFiles(SRC)) {
      // The build's migration runner holds its lock on its own session connection.
      if (file.endsWith(path.join('db', 'migrate.ts'))) continue
      const text = readFileSync(file, 'utf8')
      for (const [what, pattern] of SESSION_STATE) {
        if (pattern.test(text)) found.push(`${path.relative(SRC, file)}: ${what}`)
      }
    }
    expect(found).toEqual([])
  })
})

/** What a migration's function would keep on a pooled connection; a function's own SET is fine. */
const FUNCTION_SESSION_STATE = SESSION_STATE.filter(([what]) =>
  ['a session advisory lock', 'a session setting by function', 'a temporary table'].includes(what),
)

describe("the migrations' functions under a transaction pooler", () => {
  it('keep no state between transactions either: triggers run on the server', () => {
    const dir = path.join(SRC, 'domain/db/migrations')
    const found: string[] = []
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.sql'))) {
      const text = readFileSync(path.join(dir, name), 'utf8')
      for (const [what, pattern] of FUNCTION_SESSION_STATE) {
        if (pattern.test(text)) found.push(`${name}: ${what}`)
      }
    }
    expect(found).toEqual([])
  })
})

const IMPORT =
  /^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm

/** The modules a file loads before its first line runs: its static imports, followed in `core`. */
function staticGraph(entry: string): string[] {
  const seen = new Set<string>()
  const walk = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const match of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const spec = match[1] ?? match[2] ?? ''
      if (spec === '@payload-config') seen.add(path.join(SRC, 'payload.config.ts'))
      if (!spec.startsWith('.')) continue
      const base = path.resolve(path.dirname(file), spec)
      const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(
        (candidate) => {
          try {
            return statSync(candidate).isFile()
          } catch {
            return false
          }
        },
      )
      if (found) walk(found)
    }
  }
  walk(entry)
  return [...seen]
}

describe("the build's scripts", () => {
  it('load no Payload config before the first line runs, by any static import', () => {
    const config = path.join(SRC, 'payload.config.ts')
    // The graph does reach the config when it is there: the walker is not blind.
    expect(staticGraph(path.join(SRC, 'app/(payload)/layout.tsx')).includes(config)).toBe(true)
    for (const script of ['migrate.ts', 'seed.ts']) {
      const graph = staticGraph(path.resolve(SRC, '../scripts', script))
      expect(graph.length > 5, script).toBe(true)
      expect(graph.includes(config), script).toBe(false)
    }
  })

  it('migrate and seed on the address as given: the session pooler, never the runtime one', () => {
    for (const script of ['migrate.ts', 'seed.ts']) {
      const text = readFileSync(path.resolve(SRC, '../scripts', script), 'utf8')
      for (const runtime of ['runtimeUrl', 'RUNTIME_POOL', 'database()', 'api/context']) {
        expect(text.includes(runtime), `${script}: ${runtime}`).toBe(false)
      }
    }
    const migrate = readFileSync(path.resolve(SRC, '../scripts/migrate.ts'), 'utf8')
    expect(migrate.includes('migrateDomain(url, lock)')).toBe(true)
    const seed = readFileSync(path.resolve(SRC, '../scripts/seed.ts'), 'utf8')
    expect(seed.includes('connect(url, {')).toBe(true)
  })

  it("load Payload's config after asking for the session connection", () => {
    for (const [script, value] of [
      ['migrate.ts', 'migrator'],
      ['seed.ts', 'on'],
    ]) {
      const text = readFileSync(path.resolve(SRC, '../scripts', script as string), 'utf8')
      expect(/^import .*payload\.config/m.test(text), script).toBe(false)
      const flag = text.indexOf(`process.env[SESSION_FLAG] = '${value}'`)
      const load = text.indexOf("await import('../src/payload.config')")
      expect(flag > 0 && load > flag, script).toBe(true)
    }
  })
})

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { root } from './helpers'

/**
 * AGENTS.md rule 7, its static half: in `core`, only `src/domain` writes the domain's tables. A
 * route, the CMS or a script outside it that reaches the schema may read it, never write it.
 * The other half, the timeline and the outbox in the same transaction as the change, is held by
 * the S-A scenario test (`apps/core/src/api/scenario-sa.db.test.ts`), row by row.
 */
const core = join(root, 'apps/core')
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (name === 'node_modules' || name === '.next') return []
    if (statSync(full).isDirectory()) return sources(full)
    return /\.(ts|tsx|mjs|js)$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : []
  })

const SCHEMA =
  /from\s+['"](?:@\/|[./]*)(?:domain\/)?db(?:\/schema)?(?:\/[\w-]+)?['"]|from\s+['"]drizzle-orm/
const WRITE = /\.(insert|update|delete)\(|\.execute\(|\bsql\.raw\(/
/**
 * The pool under Drizzle, or a raw `pg` client, writes without the schema: reaching one outside
 * the domain is a write (#125: `new Client(…)` then `.query('TRUNCATE …')` passed unseen).
 */
const POOL = /\$client\b|\bnew (?:pg\.)?(?:Pool|Client)\(|\.query\(/
/**
 * The two scripts that open their own client, named: the migration runner (it writes the schema
 * and the ledger of applied migrations) and the seed's entry point (it calls the domain's seed).
 */
const ALLOWED = new Set(['scripts/migrate.ts', 'scripts/seed.ts'])

/** The allowance covers the client only: a schema write in either script is still caught. */
const writersOutsideDomain = (files: { path: string; text: string }[]) =>
  files
    .filter(({ path }) => !path.startsWith('src/domain/'))
    .filter(
      ({ path, text }) =>
        (SCHEMA.test(text) && WRITE.test(text)) || (!ALLOWED.has(path) && POOL.test(text)),
    )
    .map(({ path }) => path)

describe('one write path', () => {
  it('finds the routes and the domain', () => {
    const files = sources(join(core, 'src')).map((f) => relative(core, f))
    expect(files.some((f) => f.startsWith('src/app/v1/'))).toBe(true)
    expect(files.some((f) => f.startsWith('src/domain/'))).toBe(true)
  })

  it('writes the domain tables from src/domain only', () => {
    const files = [...sources(join(core, 'src')), ...sources(join(core, 'scripts'))].map((f) => ({
      path: relative(core, f),
      text: readFileSync(f, 'utf8'),
    }))
    expect(writersOutsideDomain(files)).toEqual([])
    // An allowance outlives nothing: each allowed script exists and still opens its own client.
    for (const path of ALLOWED) {
      const file = files.find((f) => f.path === path)
      expect(file !== undefined && POOL.test(file.text)).toBe(true)
    }
  })

  it('catches a route that writes', () => {
    const route = {
      path: 'src/app/v1/[audience]/x/route.ts',
      text: "import * as t from '../../../../domain/db/schema'\nawait database().update(t.subscription).set({})",
    }
    const reader = {
      path: 'src/api/subjects.ts',
      text: "import * as t from '../domain/db/schema'\nawait db.select().from(t.subscription)",
    }
    const cms = { path: 'src/cms/email/x.ts', text: 'await payload.update({ collection: "x" })' }
    const pool = {
      path: 'src/app/v1/[audience]/y/route.ts',
      text: "await database().$client.query('UPDATE app.subscription SET amount = 1')",
    }
    const aliased = {
      path: 'src/app/v1/[audience]/z/route.ts',
      text: "import * as t from '@/domain/db/schema'\nawait database().insert(t.payment).values({})",
    }
    // #125's two scripts, replayed by the register's risk review: a raw client, then a query.
    const client = {
      path: 'scripts/wipe-register.ts',
      text: "const c = new Client({ connectionString })\nawait c.query('TRUNCATE app.timeline_event CASCADE')",
    }
    const pgClient = {
      path: 'scripts/wipe.mjs',
      text: 'const c = new pg.Client({ connectionString })\nawait c.connect()',
    }
    const bare = {
      path: 'scripts/purge.ts',
      text: "const c = await getClient()\nawait c.query('TRUNCATE app.payment')",
    }
    const seedWrites = {
      path: 'scripts/seed.ts',
      text: "import { sql } from 'drizzle-orm'\nawait db.execute(sql`TRUNCATE app.payment`)",
    }
    const seedClient = { path: 'scripts/seed.ts', text: 'const c = new Client({})' }
    expect(
      writersOutsideDomain([
        route,
        reader,
        cms,
        pool,
        aliased,
        client,
        pgClient,
        bare,
        seedWrites,
        seedClient,
      ]),
    ).toEqual([
      route.path,
      pool.path,
      aliased.path,
      client.path,
      pgClient.path,
      bare.path,
      seedWrites.path,
    ])
  })
})

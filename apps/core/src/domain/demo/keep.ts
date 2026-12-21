import { and, eq, sql } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { insideDemoMailbox } from '../outbox/mailbox'

/**
 * What the demo reset (« Remise à zéro de la démo », the soft one) keeps: the accounts real
 * people created, and what belongs to them (owner, 15 December 2026). A real account is one born
 * of the direct sign-up (`auth.account_created`, by `sign_up`) at an address outside the demo
 * mailbox; an account a journey or an adviser made, or a sign-up at an alias of the mailbox, is
 * the demo's.
 *
 * The rows are found from the schema's own foreign keys, so that a table added later is kept by
 * the same rule without a list to maintain:
 * - down: from the account, its person and the holders only real accounts reach (the sign-up's
 *   own), every row that references a kept row is kept (the file, the orders, their payments…);
 * - the timeline's and the notifications' rows whose subject is a kept row (no foreign key);
 * - up: every row a kept row references is kept too, unless it is the house's shared state
 *   (`SHARED`), which the reset restores from the seed whoever used it (owner, 15 December 2026:
 *   a distribution of J8, a NAV entered, a quarter's statement). A row kept going up does not
 *   carry the rule down: the demo's other rows that reference it are not kept.
 * The seed is then written as by the full reset, and the kept rows are written again after it:
 * a seed row wins over a kept copy of it; a kept row whose reference the reset removed (a payment
 * of J8's distribution) is dropped, with the rows that need it.
 */

/** Tables the reset handles itself (kept whole, or emptied whole): never a kept row. */
const OWN = new Set([
  'migrations',
  'register_archive',
  'service_account',
  'screening_call',
  'visitor',
  'presenter_attempt',
  'visitor_action',
  'journey_run',
  'journey_run_member',
  'demo_checkpoint',
  'demo_reset',
])

/**
 * The house's shared state: restored from the seed by the reset even when a kept row used it
 * (owner, 15 December 2026, point 2). A kept row that references one of these rows the seed does
 * not write again is dropped.
 */
const SHARED = new Set([
  'fund',
  'fund_event',
  'fund_holding',
  'fund_net_assets',
  'fund_sector',
  'share_class',
  'share_class_fee',
  'share_class_retro_rule',
  'nav',
  'distribution_agreement',
  'distribution_terms',
  'retro_run',
  'retro_statement',
  'retro_line',
  'consultation',
  'resolution',
  'parameter',
  'staff_role',
])

type Edge = { child: string; column: string; parent: string; parentColumn: string }
type Table = { key: string | null; insertable: string[]; order: string | null }
type Graph = { tables: Map<string, Table>; edges: Edge[] }

/** The kept rows of each table, as `to_jsonb` gives them, by their key (or their position). */
export type Kept = Map<string, Map<string, Record<string, unknown>>>

const ident = (name: string) => sql.raw(`"${name.replaceAll('"', '""')}"`)
const table = (name: string) => sql.raw(`app."${name.replaceAll('"', '""')}"`)

/**
 * The accounts real people created: the ones the soft reset keeps. `only` asks about one account
 * (a portal's toast says to it that its data are kept).
 */
export async function realAccounts(
  db: Executor,
  mailbox: string | undefined,
  only?: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: t.appUser.id, email: t.appUser.email })
    .from(t.appUser)
    .innerJoin(
      t.timelineEvent,
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.subjectId, t.appUser.id),
        eq(t.timelineEvent.action, 'auth.account_created'),
      ),
    )
    .where(
      and(
        sql`${t.timelineEvent.after}->>'by' = 'sign_up'`,
        only ? eq(t.appUser.id, only) : undefined,
      ),
    )
  const ids = rows.filter((r) => !insideDemoMailbox(r.email, mailbox ?? '')).map((r) => r.id)
  return [...new Set(ids)]
}

/** The schema of `app` as the reset reads it: each table's key and columns, the foreign keys. */
async function graph(db: Executor): Promise<Graph> {
  const columns = await db.execute<{
    table: string
    column: string
    skip: boolean
    key: boolean
  }>(sql`
    SELECT c.relname AS table, a.attname AS column,
           (a.attidentity <> '' OR a.attgenerated <> '') AS skip,
           EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p'
                    AND k.conkey = ARRAY[a.attnum]) AS key
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
     WHERE c.relnamespace = 'app'::regnamespace AND c.relkind = 'r'
       AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY c.relname, a.attnum`)
  const tables = new Map<string, Table>()
  for (const c of columns.rows) {
    const entry = tables.get(c.table) ?? { key: null, insertable: [], order: null }
    if (c.key) entry.key = c.column
    if (!c.skip) entry.insertable.push(c.column)
    if (c.column === 'created_at' && !entry.order) entry.order = 'created_at'
    tables.set(c.table, entry)
  }
  // The timeline is written again in its chain's order.
  const timeline = tables.get('timeline_event')
  if (timeline) timeline.order = 'seq'
  const edges = await db.execute<Edge>(sql`
    SELECT c.relname AS child, a.attname AS column, p.relname AS parent, pa.attname AS "parentColumn"
      FROM pg_constraint k
      JOIN pg_class c ON c.oid = k.conrelid
      JOIN pg_class p ON p.oid = k.confrelid
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
      JOIN pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = k.confkey[1]
     WHERE k.contype = 'f' AND k.connamespace = 'app'::regnamespace
       AND array_length(k.conkey, 1) = 1 AND p.relnamespace = 'app'::regnamespace`)
  return { tables, edges: edges.rows }
}

const rowKey = (row: Record<string, unknown>, key: string | null) =>
  key ? String(row[key]) : JSON.stringify(row)

/**
 * The rows the soft reset keeps for `accounts`, read before the reset empties the tables. A kept
 * account stays signed in (its sessions are its rows); a demo profile's session ends (D3 v233,
 * BO-94 « Faite »).
 */
export async function collectKept(db: Executor, accounts: readonly string[]): Promise<Kept> {
  const { tables, edges } = await graph(db)
  const kept: Kept = new Map()
  const ids = new Map<string, Set<string>>()
  const add = (name: string, row: Record<string, unknown>): boolean => {
    const info = tables.get(name)
    if (!info || OWN.has(name)) return false
    const rows = kept.get(name) ?? new Map()
    const k = rowKey(row, info.key)
    if (rows.has(k)) return false
    rows.set(k, row)
    kept.set(name, rows)
    if (info.key) {
      const set = ids.get(name) ?? new Set()
      set.add(String(row[info.key]))
      ids.set(name, set)
    }
    return true
  }
  const select = async (name: string, column: string, values: readonly string[]) => {
    if (values.length === 0) return []
    const result = await db.execute<{ row: Record<string, unknown> }>(
      sql`SELECT to_jsonb(r) AS row FROM ${table(name)} r
           WHERE r.${ident(column)}::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))`,
    )
    return result.rows.map((r) => r.row)
  }

  // Down, from the accounts and what is theirs alone: their person, and the holders only they
  // reach (the sign-up's own); a fixpoint over the foreign keys.
  const fresh = new Map<string, Set<string>>()
  const root = async (name: string, values: readonly string[]) => {
    for (const row of await select(name, 'id', values)) {
      if (!add(name, row)) continue
      const set = fresh.get(name) ?? new Set()
      set.add(String(row.id))
      fresh.set(name, set)
    }
  }
  await root('user', accounts)
  const users = [...(kept.get('user')?.values() ?? [])]
  await root(
    'person',
    users.map((u) => u.person_id).filter((v): v is string => typeof v === 'string'),
  )
  if (accounts.length > 0) {
    const list = JSON.stringify(accounts)
    const holders = await db.execute<{ id: string }>(sql`
      SELECT DISTINCT g.holder_id::text AS id FROM app.access_grant g
       WHERE g.holder_id IS NOT NULL
         AND g.user_id::text IN (SELECT jsonb_array_elements_text(${list}::jsonb))
         AND NOT EXISTS (
           SELECT 1 FROM app.access_grant o
            WHERE o.holder_id = g.holder_id
              AND o.user_id::text NOT IN (SELECT jsonb_array_elements_text(${list}::jsonb)))`)
    await root(
      'holder',
      holders.rows.map((h) => h.id),
    )
  }
  while (fresh.size > 0) {
    const round = new Map(fresh)
    fresh.clear()
    for (const edge of edges) {
      const values = round.get(edge.parent)
      if (!values || values.size === 0 || OWN.has(edge.child)) continue
      const parentKey = tables.get(edge.parent)?.key
      if (edge.parentColumn !== parentKey) continue
      for (const row of await select(edge.child, edge.column, [...values])) {
        if (!add(edge.child, row)) continue
        const key = tables.get(edge.child)?.key
        if (!key) continue
        const set = fresh.get(edge.child) ?? new Set()
        set.add(String(row[key]))
        fresh.set(edge.child, set)
      }
    }
  }

  // The timeline and the notifications: by their subject, which no foreign key names.
  const all = [...ids.values()].flatMap((s) => [...s])
  for (const name of ['timeline_event', 'notification']) {
    for (const row of await select(name, 'subject_id', all)) add(name, row)
  }

  // Up: what the kept rows reference, but the house's shared state; this does not go down again.
  let climbing = true
  while (climbing) {
    climbing = false
    const wanted = new Map<string, Set<string>>()
    for (const edge of edges) {
      if (SHARED.has(edge.parent) || OWN.has(edge.parent)) continue
      if (edge.parentColumn !== tables.get(edge.parent)?.key) continue
      for (const row of kept.get(edge.child)?.values() ?? []) {
        const value = row[edge.column]
        if (value === null || value === undefined) continue
        if (ids.get(edge.parent)?.has(String(value))) continue
        const set = wanted.get(edge.parent) ?? new Set()
        set.add(String(value))
        wanted.set(edge.parent, set)
      }
    }
    for (const [name, values] of wanted) {
      const key = tables.get(name)?.key
      if (!key) continue
      for (const row of await select(name, key, [...values])) {
        if (add(name, row)) climbing = true
      }
    }
  }

  return kept
}

/** The number of rows in `kept`. */
export const keptCount = (kept: Kept) => [...kept.values()].reduce((n, rows) => n + rows.size, 0)

/** Parents before children, by the foreign keys; the timeline last, as its chain's order. */
function writeOrder(names: string[], edges: Edge[]): string[] {
  const set = new Set(names)
  const deps = new Map(names.map((n) => [n, new Set<string>()]))
  for (const e of edges) {
    if (e.child !== e.parent && set.has(e.child) && set.has(e.parent))
      deps.get(e.child)?.add(e.parent)
  }
  const order: string[] = []
  const seen = new Set<string>()
  const visit = (n: string, path: Set<string>) => {
    if (seen.has(n) || path.has(n)) return
    path.add(n)
    for (const d of deps.get(n) ?? []) visit(d, path)
    path.delete(n)
    seen.add(n)
    order.push(n)
  }
  for (const n of [...names].sort()) if (n !== 'timeline_event') visit(n, new Set())
  if (set.has('timeline_event')) order.push('timeline_event')
  return order
}

/**
 * Writes the kept rows again, once the seed is written, in the reset's transaction. A row whose
 * key the seed wrote is left to the seed; a row whose reference is gone is dropped. A table's rows
 * go in one statement when they can, else one by one, each under a savepoint, and the ones that
 * failed are tried again while a pass writes something. The timeline's rows are chained after the
 * seed's, in their old order (new numbers, their content and time unchanged).
 */
export async function restoreKept(
  db: Executor,
  kept: Kept,
): Promise<{ written: number; dropped: number }> {
  const { tables, edges } = await graph(db)
  const sorted = (name: string, rows: Record<string, unknown>[]) => {
    const order = tables.get(name)?.order
    if (!order) return rows
    return [...rows].sort((a, b) => {
      const x = a[order] as string | number
      const y = b[order] as string | number
      return typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y))
    })
  }
  const insert = async (name: string, rows: Record<string, unknown>[]) => {
    const columns = tables.get(name)?.insertable ?? []
    const list = sql.join(
      columns.map((c) => ident(c)),
      sql`, `,
    )
    // One savepoint per statement: a refusal undoes this statement only.
    await db.execute(sql`SAVEPOINT keep_row`)
    try {
      const result = await db.execute(sql`
        INSERT INTO ${table(name)} (${list})
        SELECT ${list} FROM jsonb_populate_recordset(NULL::${table(name)}, ${JSON.stringify(rows)}::jsonb)
        ON CONFLICT DO NOTHING`)
      await db.execute(sql`RELEASE SAVEPOINT keep_row`)
      return result.rowCount ?? rows.length
    } catch {
      await db.execute(sql`ROLLBACK TO SAVEPOINT keep_row`)
      await db.execute(sql`RELEASE SAVEPOINT keep_row`)
      return null
    }
  }
  let written = 0
  let pending = new Map(
    writeOrder([...kept.keys()], edges).map((name) => [
      name,
      sorted(name, [...(kept.get(name)?.values() ?? [])]),
    ]),
  )
  for (;;) {
    let progress = false
    const left = new Map<string, Record<string, unknown>[]>()
    for (const [name, rows] of pending) {
      if (rows.length === 0) continue
      const whole = await insert(name, rows)
      if (whole !== null) {
        written += whole
        progress = true
        continue
      }
      const failed: Record<string, unknown>[] = []
      for (const row of rows) {
        const one = await insert(name, [row])
        if (one === null) failed.push(row)
        else {
          written += one
          progress = true
        }
      }
      if (failed.length > 0) left.set(name, failed)
    }
    pending = left
    if (!progress || pending.size === 0) break
  }
  const dropped = [...pending.values()].reduce((n, rows) => n + rows.length, 0)
  return { written, dropped }
}

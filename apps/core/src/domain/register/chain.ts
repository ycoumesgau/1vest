import { createHash } from 'node:crypto'
import { asc, eq, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * The chain itself (foundations 8.5): its check, its head, and the first entry of a new one.
 * Kept apart from the export so that the seed's reset can open a chain without the services.
 */
type Executor = Database | Parameters<Parameters<Database['transaction']>[0]>[0]

/** The subject of the register's own entries: its opening and its exports. */
export const REGISTER_ID = '00000000-0000-4000-8000-000000000001'

export type Broken = { seq: number; kind: 'gap' | 'link' | 'content' | 'witness' | 'opening' }

export type Verification = {
  entries: number
  lastSeq: number | null
  lastHash: string | null
  /** The first link that does not hold, or null when the chain is intact. */
  broken: Broken | null
}

/** A hash kept outside the database: the last hash an earlier export carried (8.5, point 5). */
export type Witness = { seq: number; hash: string }

/**
 * Walks the whole chain and names its first broken link. Once a reset closed a chain, the first
 * entry must be `register.opened` naming the last chain of the archive, its length and its last
 * hash (`opening`): a timeline emptied without its archive, and written again, fails there.
 * With witnesses, it also checks that the entry each one names still has the hash it carried:
 * a chain rewritten whole, hashes and all, holds on its own and fails there.
 */
export async function verifyRegister(
  db: Executor,
  witnesses: readonly Witness[] = [],
): Promise<Verification> {
  const { rows } = await db.execute<{
    entries: string
    last_seq: string | null
    last_hash: string | null
    broken_seq: string | null
    broken: Broken['kind'] | null
  }>(sql`SELECT * FROM app.verify_register()`)
  const row = rows[0]
  if (!row) throw new Error('app.verify_register() returned no row')
  const result: Verification = {
    entries: Number(row.entries),
    lastSeq: row.last_seq === null ? null : Number(row.last_seq),
    lastHash: row.last_hash,
    broken:
      row.broken_seq === null || row.broken === null
        ? null
        : { seq: Number(row.broken_seq), kind: row.broken },
  }
  const { rows: archived } = await db.execute<{
    chain: number
    entries: number
    last_hash: string
  }>(
    sql`SELECT chain, count(*)::int AS entries, (array_agg(hash ORDER BY seq DESC))[1] AS last_hash
        FROM app.register_archive GROUP BY chain ORDER BY chain DESC LIMIT 1`,
  )
  const closed = archived[0]
  if (closed) {
    const [first] = await db
      .select({ action: t.timelineEvent.action, before: t.timelineEvent.before })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.seq, 1))
    if (!opens(first?.action, first?.before, closed)) result.broken = { seq: 1, kind: 'opening' }
  }
  for (const w of [...witnesses].sort((a, b) => a.seq - b.seq)) {
    const [entry] = await db
      .select({ hash: t.timelineEvent.hash })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.seq, w.seq))
    if (entry?.hash !== w.hash && (result.broken === null || w.seq < result.broken.seq)) {
      result.broken = { seq: w.seq, kind: 'witness' }
    }
  }
  return result
}

export type Closed = {
  /** The closed chain's number in the archive, or null when there was nothing to close. */
  chain: number | null
  entries: number
  lastSeq: number | null
  lastHash: string | null
}

/**
 * Closes the chain before a demo reset empties the timeline (8.5, point 6; owner, 29 November
 * 2026, « L'archiver à part »): every entry is copied to `register_archive` as it was hashed,
 * under the next chain number, in the reset's transaction. The caller holds the chain's lock.
 */
export async function closeRegister(tx: Executor): Promise<Closed> {
  const last = await head(tx)
  if (last.entries === 0) return { chain: null, ...last }
  const { rows } = await tx.execute<{ chain: number }>(
    sql`SELECT coalesce(max(chain), 0)::int + 1 AS chain FROM app.register_archive`,
  )
  const chain = rows[0]?.chain ?? 1
  await tx.execute(sql`
    INSERT INTO app.register_archive (chain, seq, prev_hash, hash, content)
    SELECT ${chain}, e.seq, e.prev_hash, e.hash, coalesce(app.register_content(e), '')
    FROM app.timeline_event e ORDER BY e.seq`)
  return { chain, ...last }
}

/**
 * The first entry of a new chain, written by the demo reset after it emptied the timeline: it
 * names the chain it closes, its number in the archive, its length and its last hash.
 */
export async function openRegister(tx: Executor, closed: Closed, now = new Date()): Promise<void> {
  await tx.insert(t.timelineEvent).values({
    subjectType: 'register',
    subjectId: REGISTER_ID,
    source: 'system',
    action: 'register.opened',
    before:
      closed.entries === 0
        ? null
        : {
            chain: closed.chain,
            entries: closed.entries,
            last_seq: closed.lastSeq,
            last_hash: closed.lastHash,
          },
    visibleToClient: 'no',
    occurredAt: now,
  })
}

export type ArchivedChain = { chain: number; entries: number; lastHash: string | null }

/** Whether an entry opens the chain that follows `closed`, naming its number, length and hash. */
function opens(
  action: string | undefined,
  before: Record<string, unknown> | null | undefined,
  closed: { chain: number; entries: number; last_hash: string | null },
): boolean {
  return (
    action === 'register.opened' &&
    before?.chain === closed.chain &&
    before?.entries === closed.entries &&
    before?.last_hash === closed.last_hash
  )
}

/**
 * Checks the closed chains of the archive, each from its number 1: the numbers follow one
 * another, each entry links to the hash before it (64 zeros for the first), its content gives
 * its hash and names the same number and hash before, and the first entry of each chain after
 * the first opens it by naming the chain before, its length and its last hash: an archived
 * tail removed shows there. Names the first entry that does not hold.
 */
export async function verifyArchive(
  db: Executor,
): Promise<{ chains: ArchivedChain[]; broken: { chain: number; seq: number } | null }> {
  const rows = await db
    .select()
    .from(t.registerArchive)
    .orderBy(asc(t.registerArchive.chain), asc(t.registerArchive.seq))
  const chains: ArchivedChain[] = []
  let broken: { chain: number; seq: number } | null = null
  let closedBefore: ArchivedChain | null = null
  for (const r of rows) {
    let current = chains[chains.length - 1]
    if (current === undefined || current.chain !== r.chain) {
      if (current !== undefined) closedBefore = current
      current = { chain: r.chain, entries: 0, lastHash: null }
      chains.push(current)
    }
    const n = current.entries + 1
    const previous = current.lastHash ?? '0'.repeat(64)
    let named: {
      seq?: unknown
      prev_hash?: unknown
      action?: string
      before?: Record<string, unknown> | null
    } = {}
    try {
      named = JSON.parse(r.content)
    } catch {}
    const holds =
      r.seq === n &&
      r.prevHash === previous &&
      named.seq === r.seq &&
      named.prev_hash === r.prevHash &&
      createHash('sha256').update(r.content, 'utf8').digest('hex') === r.hash
    const opened =
      n !== 1 ||
      closedBefore === null ||
      opens(named.action, named.before, {
        chain: closedBefore.chain,
        entries: closedBefore.entries,
        last_hash: closedBefore.lastHash,
      })
    if (!(holds && opened) && broken === null) broken = { chain: r.chain, seq: n }
    current.entries = n
    current.lastHash = r.hash
  }
  return { chains, broken }
}

/** The last row of the chain, read before a reset empties it. */
export async function head(db: Executor) {
  const [last] = await db
    .select({ seq: t.timelineEvent.seq, hash: t.timelineEvent.hash })
    .from(t.timelineEvent)
    .orderBy(sql`${t.timelineEvent.seq} DESC`)
    .limit(1)
  const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(t.timelineEvent)
  return { entries: count?.n ?? 0, lastSeq: last?.seq ?? null, lastHash: last?.hash ?? null }
}

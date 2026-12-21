import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import { journal } from '../db/migrate'
import * as t from '../db/schema'
import { coreRoot, createEmptyDatabase, runMigrations } from '../db/testing'
import { atomically, ok } from '../outcome'
import { reset, seed } from '../seed'
import { seedId } from '../seed/ids'
import { record, write, writer } from '../write'
import { closeRegister, exportRegister, verifyArchive, verifyRegister } from '.'
import { workbook } from './xlsx'

/**
 * The register chained by SHA-256 (foundations 8.5): the database chains every timeline row, the
 * check names the first broken link, and an export can be checked without the platform.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
let client: Client
const as = async (key: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: seedId('user', key), audience }))
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
const ZERO = '0'.repeat(64)
const checker = join(coreRoot, '../../scripts/register-check.mjs')

/** Writes `n` lines through the one write path, as a service does. */
async function lines(n: number, tag = 'probe') {
  const w = await as('staff-admin', 'backoffice')
  await write(conn.db, async (tx) => {
    for (let i = 0; i < n; i++) {
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: seedId('subscription', `${tag}-${i}`),
        action: `register.${tag}`,
        after: { i, note: 'Démo « été » \n\t ✓' },
        reason: i % 2 ? 'motif' : null,
      })
    }
  })
}

/** Runs statements with the table's triggers off: what the database owner can do. */
async function asOwner(statement: string, values: unknown[] = []) {
  await client.query('BEGIN')
  await client.query('ALTER TABLE app.timeline_event DISABLE TRIGGER USER')
  await client.query(statement, values)
  await client.query('ALTER TABLE app.timeline_event ENABLE TRIGGER USER')
  await client.query('COMMIT')
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // The probes rewrite rows past the triggers: they need the owner, the migration role.
  client = new Client({ connectionString: database.migratorUrl })
  await client.connect()
}, 180_000)

afterAll(async () => {
  await client?.end()
  await conn?.pool.end()
  await database?.drop()
})

describe('the chain', () => {
  it('numbers every line from 1 and links each to the one before, by SHA-256 of its content', async () => {
    await lines(4)
    const { rows } = await client.query(
      `SELECT seq, prev_hash, hash, app.register_content(e) AS content
       FROM app.timeline_event e ORDER BY seq`,
    )
    expect(rows.length).toBeGreaterThanOrEqual(4)
    let previous = ZERO
    for (const [i, row] of rows.entries()) {
      expect(Number(row.seq)).toBe(i + 1)
      expect(row.prev_hash).toBe(previous)
      expect(sha256(row.content)).toBe(row.hash)
      expect(JSON.parse(row.content).prev_hash).toBe(previous)
      previous = row.hash
    }
    expect(await verifyRegister(conn.db)).toMatchObject({ entries: rows.length, broken: null })
  })

  it('replaces whatever a caller passes for the number and the hashes', async () => {
    const { rows } = await client.query(
      `INSERT INTO app.timeline_event (subject_type, subject_id, source, action, seq, prev_hash, hash)
       VALUES ('subscription', gen_random_uuid(), 'system', 'register.forged', 1, $1, $1)
       RETURNING seq, prev_hash, hash`,
      ['f'.repeat(64)],
    )
    const [last] = rows
    expect(Number(last.seq)).toBeGreaterThan(1)
    expect(last.prev_hash).not.toBe('f'.repeat(64))
    expect((await verifyRegister(conn.db)).broken).toBeNull()
  })

  it('stays one unbroken chain under writers at the same time, a rollback leaving no gap', async () => {
    const before = await verifyRegister(conn.db)
    const failing = write(conn.db, async (tx) => {
      await record(tx, await as('staff-admin', 'backoffice'), {
        subjectType: 'subscription',
        subjectId: seedId('subscription', 'rolled-back'),
        action: 'register.rolled_back',
      })
      throw new Error('roll back')
    }).catch(() => 'rolled back')
    await Promise.all([...Array.from({ length: 12 }, (_, i) => lines(3, `w${i}`)), failing])
    const after = await verifyRegister(conn.db)
    expect(after.broken).toBeNull()
    expect(after.entries).toBe(before.entries + 36)
    expect(after.lastSeq).toBe(after.entries)
  })

  it('takes the chain lock when a write starts, before any row lock', async () => {
    // A transaction that locks a row, then writes the timeline, would wait for the chain while
    // holding the row (a deadlock with one that did the reverse): the services lock first.
    const holder = new Client({ connectionString: database.url })
    await holder.connect()
    await holder.query('BEGIN')
    await holder.query(`SELECT pg_advisory_xact_lock(hashtext('app.timeline_event.register'))`)
    const started: string[] = []
    const plain = write(conn.db, async () => {
      started.push('write')
    })
    const outcome = atomically(conn.db, async () => {
      started.push('atomically')
      return ok(null)
    })
    await new Promise((done) => setTimeout(done, 300))
    expect(started).toEqual([])
    await holder.query('COMMIT')
    await Promise.all([plain, outcome])
    await holder.end()
    expect(started.sort()).toEqual(['atomically', 'write'])
  })

  it('refuses, rather than fork, a line from a transaction that does not see the last one', async () => {
    const late = new Client({ connectionString: database.url })
    await late.connect()
    await late.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    await late.query('SELECT count(*) FROM app.timeline_event')
    await lines(1, 'meanwhile')
    const error = await late
      .query(
        `INSERT INTO app.timeline_event (subject_type, subject_id, source, action)
         VALUES ('subscription', gen_random_uuid(), 'system', 'register.late')`,
      )
      .then(
        () => null,
        (e: { code?: string }) => e,
      )
    await late.query('ROLLBACK')
    await late.end()
    expect(error?.code).toBe('23505')
    expect((await verifyRegister(conn.db)).broken).toBeNull()
  })

  it('hashes every column but its own hash', async () => {
    const columns = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = 'timeline_event' AND column_name <> 'hash'`,
    )
    const { rows } = await client.query(
      'SELECT app.register_content(e) AS content FROM app.timeline_event e LIMIT 1',
    )
    const keys = Object.keys(JSON.parse(rows[0].content)).sort()
    expect(keys).toEqual(columns.rows.map((r) => r.column_name).sort())
  })
})

describe('the check', () => {
  it('names a changed content, a changed link and a missing line, each at its number', async () => {
    await lines(3, 'tamper')
    const { rows } = await client.query(
      `SELECT id, seq FROM app.timeline_event WHERE action = 'register.tamper' ORDER BY seq`,
    )
    const [a, b, c] = rows
    await asOwner('UPDATE app.timeline_event SET reason = $1 WHERE id = $2', ['effacé', a.id])
    expect((await verifyRegister(conn.db)).broken).toEqual({ seq: Number(a.seq), kind: 'content' })
    await asOwner('UPDATE app.timeline_event SET reason = NULL WHERE id = $1', [a.id])
    expect((await verifyRegister(conn.db)).broken).toBeNull()

    const { rows: kept } = await client.query(
      'SELECT prev_hash FROM app.timeline_event WHERE id = $1',
      [b.id],
    )
    await asOwner('UPDATE app.timeline_event SET prev_hash = $1 WHERE id = $2', [ZERO, b.id])
    expect((await verifyRegister(conn.db)).broken).toEqual({ seq: Number(b.seq), kind: 'link' })
    await asOwner('UPDATE app.timeline_event SET prev_hash = $1 WHERE id = $2', [
      kept[0].prev_hash,
      b.id,
    ])

    // A line removed and put back as it was, by the owner, with the triggers off.
    const removed = async (id: string, check: () => Promise<void>) => {
      const { rows: saved } = await client.query('SELECT * FROM app.timeline_event WHERE id = $1', [
        id,
      ])
      const row = saved[0]
      const names = Object.keys(row)
      await asOwner('DELETE FROM app.timeline_event WHERE id = $1', [id])
      await check()
      await asOwner(
        `INSERT INTO app.timeline_event (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
        names.map((n) =>
          row[n] !== null && typeof row[n] === 'object' && !(row[n] instanceof Date)
            ? JSON.stringify(row[n])
            : row[n],
        ),
      )
    }
    await removed(b.id, async () => {
      expect((await verifyRegister(conn.db)).broken).toEqual({ seq: Number(b.seq), kind: 'gap' })
    })
    // The last line removed leaves a chain that holds: only a hash kept outside names it.
    const last = await verifyRegister(conn.db)
    expect(last.lastSeq).toBe(Number(c.seq))
    await removed(c.id, async () => {
      expect((await verifyRegister(conn.db)).broken).toBeNull()
      const witness = { seq: last.lastSeq ?? 0, hash: last.lastHash ?? '' }
      expect((await verifyRegister(conn.db, [witness])).broken).toEqual({
        seq: Number(c.seq),
        kind: 'witness',
      })
    })
    expect((await verifyRegister(conn.db)).broken).toBeNull()
  })

  it('finds a chain rewritten whole only against a hash kept outside', async () => {
    const kept = await verifyRegister(conn.db)
    const witness = { seq: kept.lastSeq ?? 0, hash: kept.lastHash ?? '' }
    // The owner alters the first line and recomputes every hash after it: the chain holds.
    await asOwner(`UPDATE app.timeline_event SET reason = 'réécrit' WHERE seq = 1`)
    await asOwner(`DO $$
      DECLARE r app.timeline_event; previous text := repeat('0', 64);
      BEGIN
        FOR r IN SELECT * FROM app.timeline_event ORDER BY seq LOOP
          r.prev_hash := previous;
          previous := app.register_hash(r);
          UPDATE app.timeline_event SET prev_hash = r.prev_hash, hash = previous WHERE id = r.id;
        END LOOP;
      END $$`)
    expect((await verifyRegister(conn.db)).broken).toBeNull()
    expect((await verifyRegister(conn.db, [witness])).broken).toEqual({
      seq: witness.seq,
      kind: 'witness',
    })
  })
})

describe('the export', () => {
  const run = (file: string, ...args: string[]) =>
    spawnSync(process.execPath, [checker, file, ...args], { encoding: 'utf8' })

  it('is the audit log readers’ only', async () => {
    for (const [key, audience] of [
      ['staff-sales', 'backoffice'],
      ['staff-middle-office', 'backoffice'],
      ['adviser', 'partner'],
      ['lp2-admin', 'investor'],
    ] as const) {
      const outcome = await exportRegister(conn.db, await as(key, audience))
      expect(outcome.ok, key).toBe(false)
    }
    for (const key of ['staff-admin', 'staff-compliance']) {
      expect((await exportRegister(conn.db, await as(key, 'backoffice'))).ok, key).toBe(true)
    }
  })

  it('holds the whole chain, ends on its own entry, and checks without the platform', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'register-'))
    try {
      const before = await verifyRegister(conn.db)
      const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
      if (!outcome.ok) throw new Error('the export was refused')
      const { verification } = outcome.value
      expect(verification.entries).toBe(before.entries + 1)
      const [entry] = await conn.db
        .select()
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.seq, verification.lastSeq ?? 0))
      expect(entry?.action).toBe('register.exported')
      expect(entry?.after).toMatchObject({ entries: before.entries, last_hash: before.lastHash })

      const file = join(dir, outcome.value.filename)
      writeFileSync(file, outcome.value.bytes)
      const ok = run(file)
      expect(ok.status, ok.stdout + ok.stderr).toBe(0)
      expect(ok.stdout).toContain(`Last hash: ${verification.lastHash}`)
      const witnessed = run(file, '--witness', `${before.lastSeq}:${before.lastHash}`)
      expect(witnessed.status, witnessed.stdout).toBe(0)
      const wrongWitness = run(file, '--witness', `${before.lastSeq}:${ZERO}`)
      expect(wrongWitness.status).toBe(1)

      // One character changed in the file, in a column a person reads, then in the content
      // that was hashed: the check names the line each time.
      const original = readFileSync(file)
      const altered = (needle: string) => {
        const bytes = Buffer.from(original)
        const at = bytes.indexOf(needle)
        expect(at, needle).toBeGreaterThan(0)
        bytes.write('X', at)
        writeFileSync(file, bytes)
        return run(file)
      }
      const shown = altered('register.probe<')
      expect(shown.status).toBe(1)
      expect(shown.stdout).toContain('its action differs from its content')
      const hashed = altered('register.probe&quot;')
      expect(hashed.status).toBe(1)
      expect(hashed.stdout).toContain('its content does not give its hash')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('never fails on what was stored: control characters, a carriage return, a text longer than a cell', async () => {
    const w = await as('staff-admin', 'backoffice')
    await write(conn.db, (tx) =>
      record(tx, w, {
        subjectType: 'subscription',
        subjectId: seedId('subscription', 'stored'),
        action: 'register.stored',
        before: { long: 'é'.repeat(33_000) },
        after: { note: `${'x'.repeat(40_000)}😀` },
        reason: 'a\u0001b\r\nc _x0041_ \uffff fin',
      }),
    )
    const dir = mkdtempSync(join(tmpdir(), 'register-'))
    try {
      const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
      if (!outcome.ok) throw new Error('the export was refused')
      const file = join(dir, 'stored.xlsx')
      writeFileSync(file, outcome.value.bytes)
      for (const escaped of ['_x0001_', '_x000D_', '_x005F_x0041_', '_xFFFF_']) {
        expect(outcome.value.bytes.includes(Buffer.from(escaped)), escaped).toBe(true)
      }
      const checked = run(file)
      expect(checked.status, checked.stdout + checked.stderr).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('refuses a file that is not the whole chain, or whose reading columns say otherwise', async () => {
    const { sheets } = (await import(checker)) as {
      sheets: (file: Buffer) => Map<string, string[][]>
    }
    const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
    if (!outcome.ok) throw new Error('the export was refused')
    const dir = mkdtempSync(join(tmpdir(), 'register-'))
    const file = join(dir, 'edited.xlsx')
    /** The export read back, edited, and written again with the same writer. */
    const edited = (edit: (entries: string[][], integrity: string[][]) => void, recount = true) => {
      const [first, second] = [...sheets(outcome.value.bytes).entries()]
      if (!first || !second) throw new Error('two sheets expected')
      const [[firstName, entries], [secondName, integrity]] = [first, second]
      edit(entries, integrity)
      // The sheet's count follows the lines, so that each case fails for its own reason.
      const row = integrity[1]
      if (recount && row) row[1] = String(entries.length - 1)
      writeFileSync(
        file,
        workbook([
          { name: firstName, rows: entries },
          { name: secondName, rows: integrity },
        ]),
      )
      return run(file)
    }
    try {
      expect(edited(() => {}).status).toBe(0)
      const head = edited((entries) => entries.splice(1, 2))
      expect(head.status).toBe(1)
      expect(head.stdout).toContain('the file does not start at no. 1 from 64 zeros')
      const middle = edited((entries) => entries.splice(3, 1))
      expect(middle.stdout).toContain('follows no.')
      // Cut after an earlier export, the file is that export's but for its integrity sheet.
      const tail = edited((entries) => entries.pop())
      expect(tail.stdout).toContain('the integrity sheet names another last line')
      const short = edited((entries) => entries.splice(-2, 2))
      expect(short.stdout).toContain('the file does not end on its own export entry')
      const actor = edited((entries) => {
        const last = entries[entries.length - 1]
        if (last) last[2] = 'Someone Else'
      })
      expect(actor.stdout).toContain('its actor differs from its content')
      // The count of the « Intégrité » sheet is the lines': here it says one line.
      const counted = edited((_, integrity) => {
        const row = integrity[1]
        if (row) row[1] = '1'
      }, false)
      expect(counted.stdout).toContain('the integrity sheet counts another number of lines')
      // One line rewritten and its hash recomputed: the next line no longer links to it.
      const relinked = edited((entries) => {
        const row = entries[3]
        if (!row) return
        const body = JSON.parse(row.slice(12).join(''))
        body.visible_to_client = body.visible_to_client === 'no' ? 'yes' : 'no'
        const content = JSON.stringify(body)
        row.splice(11, row.length - 11, sha256(content), content)
      })
      expect(relinked.stdout).toContain('not linked to the line before')
      // Saved again by an application that turns CR into LF and drops a control character in a
      // reading column: the content keeps them escaped by JSON, and the file still holds.
      const resaved = edited((entries) => {
        for (const row of entries) {
          if (row[9]) row[9] = row[9].replace(/\r\n?/g, '\n').replaceAll(String.fromCharCode(1), '')
        }
      })
      expect(resaved.status, resaved.stdout).toBe(0)
      const [exported] = [...sheets(outcome.value.bytes).values()]
      expect(exported?.some((r) => /\r/.test(r[9] ?? ''))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads its arguments strictly, and runs from any path', async () => {
    const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
    if (!outcome.ok) throw new Error('the export was refused')
    const { lastSeq } = outcome.value.verification
    const dir = mkdtempSync(join(tmpdir(), 'register-#'))
    try {
      const file = join(dir, 'export.xlsx')
      writeFileSync(file, outcome.value.bytes)
      expect(run(file, `--witness=${lastSeq}:${ZERO}`).status).toBe(1)
      expect(run(file, `--witness=${lastSeq}:${outcome.value.verification.lastHash}`).status).toBe(
        0,
      )
      expect(run(file, '--witnes', `${lastSeq}:${ZERO}`).status).toBe(2)
      expect(run(file, '--bogus').status).toBe(2)
      expect(run(file, '--witness', 'last').status).toBe(2)
      expect(run(file, '--witness', `${lastSeq}:${'A'.repeat(64)}`).status).toBe(2)
      // From a folder whose name holds « # », through a link: the script still runs.
      mkdirSync(join(dir, 'scripts'))
      symlinkSync(checker, join(dir, 'scripts', 'linked.mjs'))
      const linked = spawnSync(process.execPath, [join(dir, 'scripts', 'linked.mjs'), file], {
        encoding: 'utf8',
      })
      expect(linked.status, linked.stderr).toBe(0)
      expect(linked.stdout).toContain('intact')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('names a row in a written form it does not know, and still exports and archives', async () => {
    const [row] = (
      await client.query(`SELECT id, seq FROM app.timeline_event WHERE action = 'register.stored'`)
    ).rows
    await asOwner('UPDATE app.timeline_event SET form = 2 WHERE id = $1', [row.id])
    try {
      expect((await verifyRegister(conn.db)).broken).toEqual({
        seq: Number(row.seq),
        kind: 'content',
      })
      const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
      expect(outcome.ok).toBe(true)
      // The reset's copy to the archive, rolled back: it does not fail on that row.
      const copied = await conn.db
        .transaction(async (tx) => {
          await closeRegister(tx)
          throw new Error('rolled back')
        })
        .catch((e: Error) => e.message)
      expect(copied).toBe('rolled back')
    } finally {
      await asOwner('UPDATE app.timeline_event SET form = 1 WHERE id = $1', [row.id])
    }
    expect((await verifyRegister(conn.db)).broken).toBeNull()
  })

  it('says on its integrity sheet where the chain breaks', async () => {
    const [row] = (
      await client.query(`SELECT id FROM app.timeline_event WHERE action = 'register.stored'`)
    ).rows
    await asOwner(`UPDATE app.timeline_event SET reason = 'changé' WHERE id = $1`, [row.id])
    try {
      const outcome = await exportRegister(conn.db, await as('staff-compliance', 'backoffice'))
      if (!outcome.ok) throw new Error('the export was refused')
      const broken = outcome.value.verification.broken
      expect(broken?.kind).toBe('content')
      const said = `Chaîne rompue au numéro ${broken?.seq} (contenu modifié)`
      expect(outcome.value.bytes.includes(Buffer.from(said)), said).toBe(true)
    } finally {
      await asOwner(`UPDATE app.timeline_event SET reason = $1 WHERE id = $2`, [
        'a\u0001b\r\nc _x0041_ \uffff fin',
        row.id,
      ])
    }
    expect((await verifyRegister(conn.db)).broken).toBeNull()
  })
})

describe('the migration', () => {
  it('chains the lines already there, in the order they were written', async () => {
    const before = await createEmptyDatabase()
    const folder = mkdtempSync(join(tmpdir(), 'migrations-'))
    try {
      cpSync(journal.migrationsFolder, folder, { recursive: true })
      const meta = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8'))
      const index = meta.entries.findIndex((e: { tag: string }) => e.tag.endsWith('_register'))
      expect(index).toBeGreaterThan(0)
      meta.entries = meta.entries.slice(0, index)
      writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(meta))
      // Migrated by hand up to the register, as the migration role.
      const early = connect(before.migratorUrl)
      await migrate(early.db, { ...journal, migrationsFolder: folder })
      await early.pool.query(
        `INSERT INTO app.timeline_event (subject_type, subject_id, source, action, occurred_at)
         VALUES ('subscription', gen_random_uuid(), 'system', 'early.second', '2026-11-02'),
                ('subscription', gen_random_uuid(), 'system', 'early.first', '2026-11-01')`,
      )
      await migrate(early.db, journal)
      const { rows } = await early.pool.query(
        'SELECT seq, action FROM app.timeline_event ORDER BY seq',
      )
      expect(rows.map((r) => [Number(r.seq), r.action])).toEqual([
        [1, 'early.first'],
        [2, 'early.second'],
      ])
      expect(await verifyRegister(early.db)).toMatchObject({ entries: 2, broken: null })
      await early.pool.end()
    } finally {
      rmSync(folder, { recursive: true, force: true })
      await before.drop()
    }
  }, 120_000)
})

describe('the chains a reset closed', () => {
  it('ties each new chain to the one archived before it', async () => {
    await reset(conn.db, env)
    await lines(2, 'second')
    await reset(conn.db, env)
    expect((await verifyRegister(conn.db)).broken).toBeNull()
    const archive = await verifyArchive(conn.db)
    expect(archive.broken).toBeNull()
    const [closed, next] = archive.chains.slice(-2)
    if (!closed || !next) throw new Error('two archived chains expected')
    // The owner removes the last entry of a closed chain: the chain holds, the tie does not.
    const { rows } = await client.query(
      'SELECT * FROM app.register_archive WHERE chain = $1 AND seq = $2',
      [closed.chain, closed.entries],
    )
    const kept = rows[0]
    const owner = async (statement: string, values: unknown[]) => {
      await client.query('BEGIN')
      await client.query('ALTER TABLE app.register_archive DISABLE TRIGGER USER')
      await client.query(statement, values)
      await client.query('ALTER TABLE app.register_archive ENABLE TRIGGER USER')
      await client.query('COMMIT')
    }
    await owner('DELETE FROM app.register_archive WHERE chain = $1 AND seq = $2', [
      closed.chain,
      closed.entries,
    ])
    expect((await verifyArchive(conn.db)).broken).toEqual({ chain: next.chain, seq: 1 })
    await owner(
      `INSERT INTO app.register_archive (chain, seq, prev_hash, hash, content, archived_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [kept.chain, kept.seq, kept.prev_hash, kept.hash, kept.content, kept.archived_at],
    )
    expect((await verifyArchive(conn.db)).broken).toBeNull()
  })
})

describe('the reset', () => {
  it('archives the closed chain whole, and keeps the archive from any change', async () => {
    const closed = await verifyRegister(conn.db)
    const before = await verifyArchive(conn.db)
    await reset(conn.db, env)
    const archive = await verifyArchive(conn.db)
    const chain = before.chains.length + 1
    expect(archive.broken).toBeNull()
    expect(archive.chains.at(-1)).toEqual({
      chain,
      entries: closed.entries,
      lastHash: closed.lastHash,
    })
    for (const statement of [
      'UPDATE app.register_archive SET hash = hash',
      'DELETE FROM app.register_archive',
    ]) {
      await expect(client.query(statement), statement).rejects.toThrow(/append-only/)
    }
    await client.query('BEGIN')
    await client.query(`SET LOCAL app.reset = 'on'`)
    await expect(client.query('TRUNCATE app.register_archive')).rejects.toThrow(/kept/)
    await client.query('ROLLBACK')

    // The owner alters an archived entry, triggers off: the check names it.
    await client.query('BEGIN')
    await client.query('ALTER TABLE app.register_archive DISABLE TRIGGER USER')
    await client.query(
      `UPDATE app.register_archive SET content = replace(content, '"seq"', '"seq" ')
       WHERE chain = $1 AND seq = 1`,
      [chain],
    )
    await client.query('ALTER TABLE app.register_archive ENABLE TRIGGER USER')
    await client.query('COMMIT')
    expect((await verifyArchive(conn.db)).broken).toEqual({ chain, seq: 1 })
  })

  it('names a timeline emptied without its archive and written again', async () => {
    await client.query('BEGIN')
    await client.query(`SET LOCAL app.reset = 'on'`)
    await client.query('TRUNCATE app.timeline_event')
    await client.query('COMMIT')
    await lines(1, 'after')
    expect((await verifyRegister(conn.db)).broken).toEqual({ seq: 1, kind: 'opening' })
  })
})

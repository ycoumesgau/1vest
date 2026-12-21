import { and, eq, like } from 'drizzle-orm'
import type { Payload } from 'payload'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openRoutes, type RouteKit } from '../api/route-kit'
import { loadRights } from '../domain/access/authorize'
import { searchAudit } from '../domain/audit/search'
import * as t from '../domain/db/schema'
import { verifyRegister } from '../domain/register'
import { CMS_ACTOR, CMS_SUBJECT, cmsSubjectId } from '../domain/register/cms'
import { seedId } from '../domain/seed/ids'
import { MCP_CALL } from './access'
import { ensureDemoCaps } from './caps/ensure'
import { TRUSTED_LOADER } from './collections/Builders'
import { ensureEmailTemplates } from './email/ensureTemplates'
import { ensureGlossary } from './glossary/ensure'
import { cmsPayload } from './glossary/read'
import { ensureTexts } from './texts/ensure'

/**
 * The CMS's changes in the register (owner, 14 December 2026, issue #152;
 * `docs/adr/2026-11-29-register.md`): one chained timeline entry per change a builder makes, in
 * the change's own transaction; nothing for the build's loaders or a save that changed nothing.
 */
let kit: RouteKit
let payload: Payload
type Builder = { id: number; email: string; collection: 'builders' }
let builder: Builder

const entries = () =>
  kit.db
    .select()
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.subjectType, CMS_SUBJECT))
    .orderBy(t.timelineEvent.seq)

const capOf = async (key: string) => {
  const { docs } = await payload.find({
    collection: 'demo-caps',
    where: { key: { equals: key } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const cap = docs[0]
  if (!cap) throw new Error(`no cap ${key}`)
  return cap as unknown as { id: number; key: string; value: number | null }
}

const textOf = async (key: string) => {
  const { docs } = await payload.find({
    collection: 'texts',
    where: { key: { equals: key } },
    limit: 1,
    depth: 0,
    locale: 'fr',
    overrideAccess: true,
  })
  const text = docs[0]
  if (!text) throw new Error(`no text ${key}`)
  return text as unknown as { id: number; key: string; text: string | null }
}

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PAYLOAD_SECRET', 'p'.repeat(40))
  payload = await cmsPayload()
  await ensureGlossary(payload)
  await ensureTexts(payload)
  await ensureEmailTemplates(payload)
  await ensureDemoCaps(payload)
  builder = {
    ...(await payload.create({
      collection: 'builders',
      data: { email: 'builder@example.test', password: 'a-long-test-password-1' },
      overrideAccess: true,
      context: { [TRUSTED_LOADER]: true },
    })),
    collection: 'builders',
  } as Builder
}, 180_000)

afterAll(async () => {
  await payload?.db.destroy?.()
  vi.unstubAllEnvs()
  await kit?.close()
})

describe('the CMS in the register', () => {
  it('records nothing of the build: the loaders and the first account act for no builder', async () => {
    expect(await entries()).toEqual([])
    // Run again as each build does: still nothing.
    await ensureTexts(payload)
    await ensureDemoCaps(payload)
    expect(await entries()).toEqual([])
  })

  it('records a builder’s change in the admin: who, which collection, which document, what changed', async () => {
    const text = await textOf('demo.banner')
    await payload.update({
      collection: 'texts',
      id: text.id,
      locale: 'fr',
      data: { text: 'Connexion à la démonstration' },
      user: builder,
      overrideAccess: false,
    })
    const [entry, ...more] = await entries()
    expect(more).toEqual([])
    expect(entry).toMatchObject({
      action: 'cms.updated',
      subjectType: CMS_SUBJECT,
      subjectId: cmsSubjectId('texts', text.id),
      actorUserId: null,
      actorServiceKind: CMS_ACTOR,
      holderId: null,
      source: 'in_app',
      visibleToClient: 'no',
      before: { text: text.text ?? null },
      after: {
        collection: 'texts',
        document: String(text.id),
        key: 'demo.banner',
        locale: 'fr',
        builder: String(builder.id),
        via: 'admin',
        fields: ['text'],
        values: { text: 'Connexion à la démonstration' },
      },
    })
    expect((await verifyRegister(kit.db)).broken).toBe(null)
  })

  it('records nothing for a save that changed nothing', async () => {
    const before = (await entries()).length
    const text = await textOf('demo.banner')
    await payload.update({
      collection: 'texts',
      id: text.id,
      locale: 'fr',
      data: { text: text.text },
      user: builder,
      overrideAccess: false,
    })
    expect((await entries()).length).toBe(before)
  })

  it('names the connector when the change comes through it', async () => {
    const cap = await capOf('demo.emails_per_day')
    await payload.update({
      collection: 'demo-caps',
      id: cap.id,
      data: { value: 7 },
      user: builder,
      overrideAccess: false,
      context: { [MCP_CALL]: true },
    })
    const last = (await entries()).at(-1)
    expect(last?.after).toMatchObject({
      collection: 'demo-caps',
      key: 'demo.emails_per_day',
      via: 'connector',
      locale: null,
      fields: ['value'],
      values: { value: 7 },
    })
    expect(last?.before).toEqual({ value: cap.value ?? null })
  })

  it('undoes the change when the register cannot record it: one transaction', async () => {
    const cap = await capOf('demo.emails_per_day')
    const db = new Client({ connectionString: kit.migratorUrl })
    await db.connect()
    try {
      await db.query(`CREATE FUNCTION app.refuse_cms() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'refused for the test'; END $$`)
      await db.query(`CREATE TRIGGER refuse_cms BEFORE INSERT ON app.timeline_event
        FOR EACH ROW WHEN (NEW.subject_type = 'cms_document') EXECUTE FUNCTION app.refuse_cms()`)
      const before = (await entries()).length
      await expect(
        payload.update({
          collection: 'demo-caps',
          id: cap.id,
          data: { value: 9 },
          user: builder,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      expect((await capOf('demo.emails_per_day')).value).toBe(cap.value)
      expect((await entries()).length).toBe(before)
    } finally {
      await db.query('DROP TRIGGER IF EXISTS refuse_cms ON app.timeline_event')
      await db.query('DROP FUNCTION IF EXISTS app.refuse_cms()')
      await db.end()
    }
  })

  /**
   * Holds the chain's lock, runs a CMS operation, and once it waits on that lock, returns what
   * it already holds: no table written yet (no RowExclusiveLock) when the lock comes first.
   */
  async function waitsOnTheChain(
    run: () => Promise<unknown>,
    probe?: (c: Client) => Promise<void>,
  ) {
    const holder = new Client({ connectionString: process.env.DATABASE_URL })
    const prober = new Client({ connectionString: process.env.DATABASE_URL })
    await holder.connect()
    await prober.connect()
    try {
      await holder.query('BEGIN')
      await holder.query(`SELECT pg_advisory_xact_lock(hashtext('app.timeline_event.register'))`)
      const holderPid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid
      const running = run()
      let waiter: number | null = null
      for (let i = 0; i < 400 && waiter === null; i++) {
        const { rows } = await prober.query(
          `SELECT l.pid FROM pg_locks l WHERE l.locktype = 'advisory'
             AND NOT l.granted AND $1 = ANY(pg_blocking_pids(l.pid))`,
          [holderPid],
        )
        waiter = rows[0]?.pid ?? null
        if (waiter === null) await new Promise((r) => setTimeout(r, 25))
      }
      expect(waiter === null).toBe(false)
      const { rows } = await prober.query(
        `SELECT count(*)::int AS n FROM pg_locks
           WHERE pid = $1 AND locktype = 'relation' AND mode = 'RowExclusiveLock'`,
        [waiter],
      )
      const written = rows[0].n as number
      if (probe) await probe(prober)
      await holder.query('COMMIT')
      await running
      return written
    } finally {
      await holder.end()
      await prober.end()
    }
  }

  it('takes the chain’s lock before it writes the document’s row: update, create, delete', async () => {
    const cap = await capOf('demo.emails_per_day')
    const updated = await waitsOnTheChain(
      () =>
        payload.update({
          collection: 'demo-caps',
          id: cap.id,
          data: { value: 11 },
          user: builder,
          overrideAccess: false,
        }),
      async (prober) => {
        // The document's row is not held yet: the CMS waits on the chain before it writes.
        await prober.query('BEGIN')
        await prober.query('SELECT 1 FROM cms.demo_caps WHERE id = $1 FOR UPDATE NOWAIT', [cap.id])
        await prober.query('ROLLBACK')
      },
    )
    expect(updated).toBe(0)
    expect((await capOf('demo.emails_per_day')).value).toBe(11)
    let account: { id: number } | null = null
    const created = await waitsOnTheChain(async () => {
      account = await payload.create({
        collection: 'builders',
        data: { email: 'third-builder@example.test', password: 'a-third-long-password-4' },
        user: builder,
        overrideAccess: false,
      })
    })
    expect(created).toBe(0)
    const id = (account as { id: number } | null)?.id
    if (id === undefined) throw new Error('no account created')
    const deleted = await waitsOnTheChain(() =>
      payload.delete({ collection: 'builders', id, user: builder, overrideAccess: false }),
    )
    expect(deleted).toBe(0)
  })

  it('records an e-mail template’s change, and in English nothing the French fills in', async () => {
    const { docs } = await payload.find({
      collection: 'email-templates',
      limit: 1,
      depth: 0,
      locale: 'en',
      fallbackLocale: false as never,
      overrideAccess: true,
    })
    const template = docs[0] as unknown as { id: number; key: string; subject: string }
    const before = (await entries()).length
    await payload.update({
      collection: 'email-templates',
      id: template.id,
      locale: 'en',
      data: { subject: `${template.subject} (edited)` },
      user: builder,
      overrideAccess: false,
    })
    // The lexicon: an English save while an English field is empty and the French one filled,
    // both set as the build's loaders do, unrecorded.
    const { docs: lexicon } = await payload.find({
      collection: 'glossary',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const entry = lexicon[0] as unknown as { id: number } | undefined
    if (!entry) throw new Error('no lexicon entry')
    await payload.update({
      collection: 'glossary',
      id: entry.id,
      locale: 'fr',
      data: { long: 'Une définition longue, en français seulement.' },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'glossary',
      id: entry.id,
      locale: 'en',
      data: { long: null },
      overrideAccess: true,
    })
    expect((await entries()).length).toBe(before + 1)
    await payload.update({
      collection: 'glossary',
      id: entry.id,
      locale: 'en',
      data: { short: 'Only the English short text.' },
      user: builder,
      overrideAccess: false,
    })
    const added = (await entries()).slice(before)
    expect(
      added.map((e) => {
        const a = e.after as { collection: string; locale: string; fields: string[] }
        return [a.collection, a.locale, a.fields]
      }),
    ).toEqual([
      ['email-templates', 'en', ['subject']],
      ['glossary', 'en', ['short']],
    ])
  })

  it('records nothing for a builder’s read or an account saved unchanged; a new password by name', async () => {
    const before = (await entries()).length
    await payload.find({ collection: 'texts', user: builder, overrideAccess: false, limit: 1 })
    await payload.update({
      collection: 'builders',
      id: builder.id,
      data: {},
      user: builder,
      overrideAccess: false,
    })
    expect((await entries()).length).toBe(before)
    await payload.update({
      collection: 'builders',
      id: builder.id,
      data: { password: 'a-new-long-test-password-3' },
      user: builder,
      overrideAccess: false,
    })
    const added = (await entries()).slice(before)
    expect(added.map((e) => [e.action, (e.after as { fields: string[] }).fields])).toEqual([
      ['cms.updated', ['password']],
    ])
    expect(added[0]?.before).toBe(null)
    expect(JSON.stringify(added[0]).includes('a-new-long')).toBe(false)
  })

  it('compares related entries by id, whatever the depth a caller reads at', async () => {
    const { docs } = await payload.find({
      collection: 'glossary',
      where: { related: { exists: true } },
      locale: 'fr',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })
    const entry = docs.find((d) => (d.related ?? []).length > 0)
    if (!entry) throw new Error('no entry with related entries in the seed')
    const before = (await entries()).length
    // The Local API's default depth populates `related` in the document it returns.
    await payload.update({
      collection: 'glossary',
      id: entry.id,
      locale: 'fr',
      data: { long: 'Une définition plus longue, pour le registre.' },
      user: builder,
      overrideAccess: false,
    })
    const added = (await entries()).slice(before)
    expect(added.map((e) => (e.after as { fields: string[] }).fields)).toEqual([['long']])
  })

  it('names an account’s fields, never their values, when a builder adds or removes one', async () => {
    const other = await payload.create({
      collection: 'builders',
      data: { email: 'second-builder@example.test', password: 'another-long-password-2' },
      user: builder,
      overrideAccess: false,
    })
    await payload.delete({
      collection: 'builders',
      id: other.id,
      user: builder,
      overrideAccess: false,
    })
    const accounts = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, cmsSubjectId('builders', other.id)),
          like(t.timelineEvent.action, 'cms.%'),
        ),
      )
      .orderBy(t.timelineEvent.seq)
    expect(accounts.map((e) => e.action)).toEqual(['cms.created', 'cms.deleted'])
    for (const e of accounts) {
      expect(e.before).toBe(null)
      expect((e.after as { fields: string[] }).fields.includes('email')).toBe(true)
      expect('values' in (e.after as object)).toBe(false)
      expect(JSON.stringify(e).includes('second-builder')).toBe(false)
    }
    expect((await verifyRegister(kit.db)).broken).toBe(null)
  })

  it('shows in the audit log, the CMS as the actor and the document by its key', async () => {
    const rights = await loadRights(kit.db, {
      sessionId: 'test',
      userId: seedId('user', 'staff-compliance'),
      audience: 'backoffice',
    })
    const read = await searchAudit(kit.db, rights, {})
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const line = read.value.items.find((l) => l.subject.type === CMS_SUBJECT)
    expect(line?.actor).toEqual({ type: 'service', service: CMS_ACTOR })
    expect(read.value.items.some((l) => l.subject.reference === 'texts / demo.banner')).toBe(true)
  })
})

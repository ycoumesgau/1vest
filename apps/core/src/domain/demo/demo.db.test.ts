import { eq, like } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { PREFILL_REMOVED, preparePrefillUpload } from '../clients/prefill'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { isSeedDocumentKey, seedStatementKey } from '../documents/seed-documents'
import { memoryStorage } from '../documents/storage'
import { lastRestore } from '../reads/backoffice'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { SEED_ORDERS } from '../seed/people'
import { createDraft } from '../subscriptions/service'
import { record, type Tx, writer } from '../write'
import { resetDemo } from './service'

/** DL-15: the reset asks for the presenter's code (PRD 50, 6.5). */
const PRESENTER_CODE = 'presenter-code-of-the-test'
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: 'a-test-secret-of-at-least-thirty-two-characters',
  DEMO_PRESENTER_CODE: PRESENTER_CODE,
}
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const as = async (key: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: seedId('user', key), audience }))

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('the demo reset', () => {
  it('is an administrator’s, confirmed, restores the seed and keeps its author', async () => {
    const draft = await createDraft(conn.db, await as('adviser', 'partner'), {
      holderId: seedId('holder', 'client-1'),
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_500_000,
    })
    expect(draft.ok).toBe(true)
    // A meeting pack (PAR-71) and the fund it presents: gone with the reset.
    const [pack] = await conn.db
      .insert(t.meetingPack)
      .values({
        adviserFirmId: seedId('organisation', 'firm-helianthe'),
        holderId: seedId('holder', 'client-1'),
        purpose: 'annual_review',
        assemblyRequestedAt: new Date(),
        createdBy: seedId('user', 'adviser'),
      })
      .returning({ id: t.meetingPack.id })
    await conn.db.insert(t.meetingPackFund).values({
      meetingPackId: pack?.id as string,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      position: 0,
    })

    const middle = await resetDemo(
      conn.db,
      await as('staff-middle-office', 'backoffice'),
      { confirm: 'reset', code: PRESENTER_CODE },
      env,
    )
    expect(middle.ok).toBe(false)
    const adviser = await resetDemo(
      conn.db,
      await as('adviser', 'partner'),
      { confirm: 'reset', code: PRESENTER_CODE },
      env,
    )
    expect(adviser.ok).toBe(false)
    const unconfirmed = await resetDemo(
      conn.db,
      await as('staff-admin', 'backoffice'),
      { confirm: true, code: PRESENTER_CODE },
      env,
    )
    expect(unconfirmed).toMatchObject({ status: 400, fields: { confirm: 'required' } })
    // BO-94 reads the last restore: none after the first seed, and to an administrator only.
    const adminRights = async () => (await as('staff-admin', 'backoffice')).rights
    expect(await lastRestore(conn.db, await adminRights())).toEqual({
      ok: true,
      value: { lastRestore: null },
    })
    for (const [key, audience, status] of [
      ['staff-middle-office', 'backoffice', 404],
      ['adviser', 'partner', 404],
    ] as const) {
      const read = await lastRestore(conn.db, (await as(key, audience)).rights)
      expect(read, key).toMatchObject({ ok: false, status })
    }

    // A document dropped to pre-fill a client, never read (PAR-23): the reset empties the
    // timeline that finds it, so it removes it.
    const storage = memoryStorage()
    const prepared = await preparePrefillUpload(conn.db, await as('adviser', 'partner'), storage, {
      mimeType: 'application/pdf',
      sizeBytes: 100,
      adviserFirmId: null,
    })
    if (!prepared.ok) throw new Error('prefill upload not prepared')
    await storage.write(prepared.value.key, Buffer.from('%PDF-1.7'))
    // Another, read and removed, then uploaded again by its URL, still valid: removed too.
    const again = await preparePrefillUpload(conn.db, await as('adviser', 'partner'), storage, {
      mimeType: 'application/pdf',
      sizeBytes: 100,
      adviserFirmId: null,
    })
    if (!again.ok) throw new Error('prefill upload not prepared')
    const byAdviser = await as('adviser', 'partner')
    await conn.db.transaction((tx) =>
      record(tx as Tx, byAdviser, {
        subjectType: 'adviser_firm',
        subjectId: seedId('organisation', 'firm-helianthe'),
        action: PREFILL_REMOVED,
        after: { prefillKey: again.value.key },
        staffOnly: true,
      }),
    )
    await storage.write(again.value.key, Buffer.from('%PDF-1.7'))
    // A statement and a form of the seed rendered at a first read: rendered again after it.
    const statement = seedStatementKey(seedId('holder', 'client-1'), '2026-06-30')
    const [form] = await conn.db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.category, 'subscription_form'))
      .limit(1)
    await storage.write(statement, Buffer.from('%PDF-1.7'))
    await storage.write(form?.key ?? '', Buffer.from('%PDF-1.7'))
    // A simulated fund's report, frozen at its first read: rendered again after it.
    const [report] = await conn.db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(like(t.document.storageKey, 'funds/%/simulated-report/%'))
      .limit(1)
    await storage.write(report?.key ?? '', Buffer.from('%PDF-1.7'))
    // Its rules, frozen at their first read with the fund's name of that day: rendered again too.
    const [terms] = await conn.db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(like(t.document.storageKey, 'funds/%/simulated-terms/%'))
      .limit(1)
    await storage.write(terms?.key ?? '', Buffer.from('%PDF-1.7'))
    // A holder's own upload, not the seed's: kept.
    const kept = `holders/${seedId('holder', 'client-1')}/${seedId('document', 'kept')}`
    await conn.db.insert(t.document).values({
      id: seedId('document', 'kept'),
      class: 'personal',
      category: 'proof',
      title: 'kept',
      holderId: seedId('holder', 'client-1'),
      language: 'fr',
      visibility: 'holder',
      storageKey: kept,
      mimeType: 'application/pdf',
      sizeBytes: 8,
      sha256: '0'.repeat(64),
      source: 'upload',
    })
    await storage.write(kept, Buffer.from('%PDF-1.7'))

    const done = await resetDemo(
      conn.db,
      await as('staff-admin', 'backoffice'),
      { confirm: 'reset', code: PRESENTER_CODE },
      env,
      storage,
    )
    expect(done.ok).toBe(true)
    expect([storage.objects.has(prepared.value.key), storage.objects.has(again.value.key)]).toEqual(
      [false, false],
    )
    expect(isSeedDocumentKey(form?.key ?? '')).toBe(true)
    expect([storage.objects.has(statement), storage.objects.has(form?.key ?? '')]).toEqual([
      false,
      false,
    ])
    expect(report !== undefined).toBe(true)
    expect(storage.objects.has(report?.key ?? '')).toBe(false)
    expect(terms !== undefined).toBe(true)
    expect(storage.objects.has(terms?.key ?? '')).toBe(false)
    expect(storage.objects.has(kept)).toBe(true)
    const restored = await lastRestore(conn.db, await adminRights())
    expect(restored).toMatchObject({
      ok: true,
      value: {
        lastRestore: {
          kind: 'reset',
          checkpoint: null,
          // The full reset: « complète » on BO-94.
          soft: false,
          by: { id: seedId('user', 'staff-admin'), name: expect.any(String) },
        },
      },
    })
    // The seed's past orders are back, and only them, done and owned by no one.
    expect(
      (
        await conn.db
          .select({
            id: t.subscription.id,
            status: t.subscription.status,
            ownerRole: t.subscription.ownerRole,
          })
          .from(t.subscription)
      )
        .map((s) => [s.id, s.status, s.ownerRole])
        .sort(),
    ).toEqual(SEED_ORDERS.map((id) => [id, 'units_issued', 'none']).sort())
    expect(await conn.db.select().from(t.meetingPack)).toEqual([])
    expect(await conn.db.select().from(t.meetingPackFund)).toEqual([])
    const lines = await conn.db.select().from(t.timelineEvent)
    // The register's new chain opens first, then the seed's line (a client of Hélianthe left with
    // no referent, D2 v145 state 4; Santerre Participations' review due, reminded thrice and
    // restricted, D2 v148 PAR-21-foyer; the files kept up to date; VDL VIII's distribution sent to its two holders, BO-80),
    // then the reset's own line (foundations 8.5).
    expect(lines.sort((a, b) => a.seq - b.seq).map((l) => [l.action, l.actorUserId])).toEqual([
      ['register.opened', null],
      ['holder.referent_changed', null],
      ['file.update_due', null],
      ['file.reminded', null],
      ['file.reminded', null],
      ['file.reminded', null],
      ['file.restricted', seedId('user', 'staff-compliance')],
      // Keeping files up to date (BO-45, PAR-26): two approvals; Thibault Lescure's passport
      // ended, his update opened by the night, Julien Abadie's reminder; Margaux Delorme's update
      // opened by the night, sent by her.
      ['file.approved', seedId('user', 'staff-compliance')],
      ['file.approved', seedId('user', 'staff-compliance')],
      ['file.block_aged', null],
      ['file.block_aged', null],
      ['file.update_due', null],
      ['file.reminded', seedId('user', 'adviser')],
      ['file.update_due', null],
      ['file.block_saved', seedId('user', 'client-delorme')],
      ['file.update_submitted', seedId('user', 'client-delorme')],
      ['file.confirmed_by_holder', seedId('user', 'client-delorme')],
      ['payment.sent', seedId('user', 'staff-middle-office')],
      ['payment.sent', seedId('user', 'staff-middle-office')],
      ['demo.reset', seedId('user', 'staff-admin')],
    ])
    const [admin] = await conn.db
      .select()
      .from(t.appUser)
      .where(eq(t.appUser.id, seedId('user', 'staff-admin')))
    expect(admin?.email.includes('+bo-admin@')).toBe(true)
    // The last of the restores is told: a later checkpoint's line comes first.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'demo',
      subjectId: seedId('user', 'staff-admin'),
      actorUserId: seedId('user', 'staff-admin'),
      source: 'in_app',
      action: 'demo.checkpoint',
      after: { checkpoint: 'retail_funded' },
      visibleToClient: 'no',
      occurredAt: new Date(Date.now() + 60_000),
    })
    expect(await lastRestore(conn.db, await adminRights())).toMatchObject({
      ok: true,
      value: { lastRestore: { kind: 'checkpoint', checkpoint: 'retail_funded' } },
    })
  })
})

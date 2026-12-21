import { createHash } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize, loadRights, type Rights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { memoryStorage } from '../documents/storage'
import type { Outcome } from '../outcome'
import { centralise } from '../payments/centralisation'
import { simulateIncoming } from '../payments/service'
import { listDocuments } from '../reads'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAndSign } from '../signing/complete'
import { TEST_SECRET } from '../test-kit'
import { writer } from '../write'
import { seeAll } from './checks'
import { issueSubscriptionNotice } from './notice'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  DECLARATIONS_VERSION,
  fill,
  openKid,
} from './service'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const CLIENT = user('client-1')
const ADVISER = user('adviser')
const MIDDLE = user('staff-middle-office')
const HOLDER = seedId('holder', 'client-1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

const rights = (userId: string, audience: Audience): Promise<Rights> =>
  loadRights(conn.db, { sessionId: 'test', userId, audience })
const as = async (userId: string, audience: Audience) => writer(await rights(userId, audience))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok)
    throw new Error(`refused: ${JSON.stringify(outcome)} ${new Error().stack?.split('\n')[2]}`)
  return outcome.value
}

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

async function report() {
  const [doc] = await conn.db
    .insert(t.document)
    .values({
      class: 'personal',
      category: 'suitability_report',
      title: 'Rapport d’adéquation',
      storageKey: 'test/report.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: HOLDER,
      visibility: 'holder',
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}

describe('a retail subscription through the services', () => {
  it('runs S-A: the adviser starts, the client signs, both gates, funds, units', async () => {
    const draft = value(
      await createDraft(conn.db, await as(ADVISER, 'partner'), {
        holderId: HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 300,
      }),
    )
    expect(draft.channel).toBe('advised')
    expect(draft.status).toBe('draft')
    value(await act(conn.db, await as(ADVISER, 'partner'), draft.id, 'send_to_client'))

    value(
      await fill(conn.db, await as(CLIENT, 'investor'), draft.id, {
        answers: { paymentMethod: 'transfer' },
      }),
    )
    value(await act(conn.db, await as(CLIENT, 'investor'), draft.id, 'complete'))
    value(
      await act(conn.db, await as(ADVISER, 'partner'), draft.id, 'attest', {
        reportDocumentId: await report(),
      }),
    )
    value(await openKid(conn.db, await as(CLIENT, 'investor'), draft.id, '2026-02'))
    // INV-53's groups, never INV-67's institutional ones, at the retail texts' version.
    expect(
      await acceptDeclarations(conn.db, await as(CLIENT, 'investor'), draft.id, [
        'capital_calls',
        'investor_category',
      ]),
    ).toMatchObject({ status: 400, fields: { groups: 'unknown' } })
    value(
      await acceptDeclarations(conn.db, await as(CLIENT, 'investor'), draft.id, DECLARATION_GROUPS),
    )
    const [declared] = await conn.db
      .select({ d: t.subscription.declarationsAccepted })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect(declared?.d.map((d) => d.version)).toEqual(
      DECLARATION_GROUPS.map(() => DECLARATIONS_VERSION),
    )
    const signed = value(
      await readAndSign(conn.db, await as(CLIENT, 'investor'), draft.id, {
        secret: TEST_SECRET,
        storage: memoryStorage(),
      }),
    )
    expect(signed.status).toBe('under_review')

    // BO-21: the middle office looks at each line to look at, then validates.
    value(await seeAll(conn.db, await as(MIDDLE, 'backoffice'), draft.id))
    const approved = value(await act(conn.db, await as(MIDDLE, 'backoffice'), draft.id, 'check'))
    expect(approved.status).toBe('approved')
    value(await simulateIncoming(conn.db, await as(MIDDLE, 'backoffice'), draft.id, 'exact'))
    // A store that fails once the notice is stored (a timeout on our side): nothing is
    // issued, and the notice is removed (#919).
    const failing = memoryStorage()
    await expect(
      centralise(
        conn.db,
        await as(MIDDLE, 'backoffice'),
        {
          ...failing,
          async write(key, bytes) {
            await failing.write(key, bytes)
            throw new Error('storage: write 500')
          },
        },
        { shareClassId: VCE3_A, cutOffDate: '2026-11-13' },
      ),
    ).rejects.toThrow('storage: write 500')
    const [unissued] = await conn.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect([failing.objects.size, unissued?.status]).toEqual([0, 'funded'])
    const store = memoryStorage()
    const result = value(
      await centralise(conn.db, await as(MIDDLE, 'backoffice'), store, {
        shareClassId: VCE3_A,
        cutOffDate: '2026-11-13',
      }),
    )
    expect(result.issued.map((i) => i.subscriptionId)).toEqual([draft.id])
    // Her « avis d'opéré » (#919, D1 (suite) v11): filed once, tied to the order, in the store.
    const filed = await conn.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.subscriptionId, draft.id), eq(t.document.category, 'contract_note')))
    expect(filed.map((d) => [d.title, d.holderId, d.visibility, d.source, d.pageCount])).toEqual([
      ['Avis d’opéré · Souscription 1vest Capital Europe 3', HOLDER, 'holder', 'generated', 1],
    ])
    const notice = filed[0] as typeof t.document.$inferSelect
    const bytes = store.objects.get(notice.storageKey)
    expect(bytes?.subarray(0, 5).toString()).toBe('%PDF-')
    expect(notice.sha256).toBe(
      createHash('sha256')
        .update(bytes ?? '')
        .digest('hex'),
    )
    // Her side reads it by its title in her language, and so does the firm that advised it.
    const hers = value(await listDocuments(conn.db, await rights(CLIENT, 'investor'), HOLDER))
    expect(hers.find((d) => d.id === notice.id)).toMatchObject({
      subscriptionId: draft.id,
      subscriptionNotice: { fund: '1vest Capital Europe 3' },
    })
    const firm = value(await listDocuments(conn.db, await rights(ADVISER, 'partner'), HOLDER))
    expect(firm.some((d) => d.id === notice.id)).toBe(true)
    // The firm does not read it while its balance counts direct units she hides (#253), nor
    // when another firm advised the order; she always does.
    const firmReads = async () =>
      value(await listDocuments(conn.db, await rights(ADVISER, 'partner'), HOLDER)).some(
        (d) => d.id === notice.id,
      )
    // BO-31 « Vu par » says what `authorize` lets the firm read.
    const staffSays = async () =>
      value(await listDocuments(conn.db, await rights(MIDDLE, 'backoffice'), HOLDER)).find(
        (d) => d.id === notice.id,
      )?.subscriptionNotice?.firmReads
    const [holder] = await conn.db
      .select({ shown: t.holder.directOrdersShown, firmId: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, HOLDER))
    const [other] = await conn.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(
        and(
          eq(t.organisation.kind, 'adviser_firm'),
          sql`${t.organisation.id} <> ${holder?.firmId}`,
        ),
      )
      .limit(1)
    const setHidden = (hidden: boolean) =>
      conn.db
        .update(t.document)
        .set({ holdsHiddenUnits: hidden })
        .where(eq(t.document.id, notice.id))
    const setShown = (shown: boolean) =>
      conn.db.update(t.holder).set({ directOrdersShown: shown }).where(eq(t.holder.id, HOLDER))
    const setFirm = (id: string | null | undefined) =>
      conn.db
        .update(t.subscription)
        .set({ adviserFirmId: id ?? null })
        .where(eq(t.subscription.id, draft.id))
    const [channel] = await conn.db
      .select({ channel: t.subscription.channel })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    const setChannel = (c: NonNullable<typeof channel>['channel']) =>
      conn.db.update(t.subscription).set({ channel: c }).where(eq(t.subscription.id, draft.id))
    try {
      await setHidden(true)
      await setShown(false)
      expect(await firmReads()).toBe(false)
      expect(await staffSays()).toBe(false)
      await setShown(true)
      expect(await firmReads()).toBe(true)
      expect(await staffSays()).toBe(true)
      await setHidden(false)
      await setFirm(other?.id)
      expect(await firmReads()).toBe(false)
      expect(await staffSays()).toBe(false)
      expect(
        value(await listDocuments(conn.db, await rights(CLIENT, 'investor'), HOLDER)).some(
          (d) => d.id === notice.id,
        ),
      ).toBe(true)
      // A direct order's notice: her firm reads it only while she shows it her direct orders.
      await setChannel('direct')
      await setFirm(null)
      await setShown(false)
      expect(await firmReads()).toBe(false)
      expect(await staffSays()).toBe(false)
      await setShown(true)
      expect(await firmReads()).toBe(true)
      expect(await staffSays()).toBe(true)
    } finally {
      await setChannel(channel?.channel ?? 'advised')
      await setFirm(holder?.firmId)
      await setHidden(notice.holdsHiddenUnits)
      await setShown(holder?.shown ?? false)
    }
    // A grant on this one order reads the order, not its notice: its balance counts her other
    // orders of the class, which the grant does not reach.
    const one = user('lp3-contact')
    const [grant] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: one,
        scope: 'subscription',
        subscriptionId: draft.id,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const its = await rights(one, 'investor')
      expect([
        (await authorize(conn.db, its, 'subscription.read', { kind: 'subscription', id: draft.id }))
          .allowed,
        (await authorize(conn.db, its, 'document.read', { kind: 'document', id: notice.id }))
          .allowed,
      ]).toEqual([true, false])
    } finally {
      await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
    // Its flag says whether the balance counts units her direct orders bought, whatever she
    // shows the firm that day (#253): she may hide them later. In a transaction rolled back.
    const flagged = await conn.db
      .transaction(async (tx) => {
        await tx.update(t.holder).set({ directOrdersShown: true }).where(eq(t.holder.id, HOLDER))
        const [direct] = await tx
          .insert(t.subscription)
          .values({
            reference: 'SOUS-TEST-DIRECT',
            holderId: HOLDER,
            fundId: draft.fundId,
            shareClassId: VCE3_A,
            channel: 'direct',
            amount: 1_000_000,
            status: 'units_issued',
            ownerRole: 'none',
            initiatorUserId: CLIENT,
          })
          .returning({ id: t.subscription.id })
        await tx.insert(t.operation).values({
          holderId: HOLDER,
          shareClassId: VCE3_A,
          type: 'subscription',
          unitsScaled: 10_000,
          amount: 1_000_000,
          valueDate: '2020-01-02',
          subscriptionId: direct?.id,
        })
        const [order] = await tx
          .select()
          .from(t.subscription)
          .where(eq(t.subscription.id, draft.id))
        const id = await issueSubscriptionNotice(
          tx,
          await as(MIDDLE, 'backoffice'),
          memoryStorage(),
          order as typeof t.subscription.$inferSelect,
          {
            nav: { value: '158.510000', date: '2026-11-20' } as never,
            cutOffDate: '2026-11-20',
            unitsScaled: 157_718,
            remainder: 0,
          },
        )
        const [row] = await tx
          .select({ hidden: t.document.holdsHiddenUnits })
          .from(t.document)
          .where(eq(t.document.id, id))
        throw Object.assign(new Error('rollback'), { hidden: row?.hidden })
      })
      .catch((e: { hidden?: boolean }) => e.hidden)
    expect(flagged).toBe(true)
    const [after] = await conn.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect(after?.status).toBe('units_issued')
    // 25,000 € at 158.51 €: 157.718 units (three decimals, rounded down).
    expect(result.issued[0]?.unitsScaled).toBe(157_718)

    const lines = await conn.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, draft.id))
      .orderBy(t.timelineEvent.occurredAt)
    expect(lines.map((l) => l.action)).toEqual([
      'subscription.created',
      'subscription.send_to_client',
      'subscription.filled',
      'subscription.complete',
      'subscription.attest',
      'subscription.kid_opened',
      'subscription.declarations_accepted',
      // VCE 3 A's key information document (#586), the fund rules and the form read to their
      // end, and the code sent (INV-54).
      'subscription.document_read',
      'subscription.document_read',
      'subscription.document_read',
      'subscription.signature_code_sent',
      'subscription.signed',
      // BO-21: line 9, the bank account, looked at by the middle office.
      'subscription.check_seen',
      'subscription.checked',
      'subscription.approved',
      'subscription.funded',
      'subscription.units_issued',
    ])
    const notices = await conn.db
      .select({ code: t.notification.code, to: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, draft.id)))
    const codes = (to: string) => notices.filter((n) => n.to === to).map((n) => n.code)
    expect(codes(CLIENT)).toEqual(['N1', 'N5', 'N6', 'N7', 'N9'])
    expect(codes(ADVISER).includes('N6') && codes(ADVISER).includes('N9')).toBe(true)
    const outbox = await conn.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientUserId, CLIENT))
    // One e-mail a notice, and the code that signed.
    expect(Number(outbox[0]?.n)).toBe(codes(CLIENT).length + 1)
  })
})

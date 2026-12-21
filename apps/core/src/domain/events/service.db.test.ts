import { randomUUID } from 'node:crypto'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { passesIbanCheck } from '../payments/expected'
import { listDocuments } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { eventAudience, getFundEvent, listFundEvents, listPaymentsToSend } from './reads'
import {
  announceEvent,
  cancelEvent,
  confirmEvent,
  EVENT_TARGETS,
  fileNotice,
  holdAssembly,
  payDistribution,
  perUnitCents,
  previewConfirmation,
  sendPayment,
  simulateCallPayment,
} from './service'

/**
 * BO-82 (foundations 4.2, 6.5): the middle office announces a capital call, a distribution or an
 * assembly, confirms its amount, which makes one entitlement and one payment per holder (split by
 * the origin of its units, or one per commitment), and pays or holds it; each step tells the
 * holders' users, and their adviser for a stake its firm reads (N17, E10).
 */
let kit: Kit
const NOW = new Date('2026-12-02T09:00:00Z')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const LP2_VIE = seedId('holder', 'lp2-vie')
const LP2_GROWTH = seedId('commitment', 'lp2-vie:onevest-scale-up-fund-iv')
const QP2020_A = shareClassId('qorval-patrimoine-2020', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)
const eventRow = async (id: string) =>
  (await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, id)))[0]
const entitlements = (id: string) =>
  kit.db
    .select({ ent: t.eventEntitlement, payment: t.payment })
    .from(t.eventEntitlement)
    .innerJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
    .where(eq(t.eventEntitlement.fundEventId, id))
/** The N17 lines of an event, by recipient. */
const told = async (id: string) =>
  (
    await kit.db
      .select({ to: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, id), eq(t.notification.code, 'N17')))
  ).map((n) => n.to)
/** A notice: one of the fund's documents, published for its holders unless said otherwise. */
const notice = async (fundId: string, over: Partial<typeof t.document.$inferInsert> = {}) => {
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'generic',
      category: 'notice',
      title: 'Avis de démonstration',
      fundId,
      visibility: 'fund_holders',
      storageKey: `test/notice-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '1'.repeat(64),
      source: 'test',
      publishedAt: NOW,
      ...over,
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}
const actions = async (id: string) =>
  (
    await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, id))
      .orderBy(t.timelineEvent.seq)
  ).map((e) => e.action)

describe('who enters an event', () => {
  it('is the middle office: an adviser, a client and compliance are refused', async () => {
    const input = { fundId: VCE3, kind: 'assembly' as const, dueDate: '2027-03-15' }
    for (const w of [
      await kit.adviser(),
      await kit.client(),
      await kit.compliance(),
      await kit.as(PEOPLE.sales, 'backoffice'),
    ]) {
      const outcome = await announceEvent(kit.db, w, input)
      expect(outcome.ok).toBe(false)
      expect([403, 404].includes((outcome as { status: number }).status)).toBe(true)
    }
  })
})

describe('announcing', () => {
  it('refuses a day passed, an unknown class, a call with no commitment and an amount of the wrong kind', async () => {
    const w = await middle()
    const base = { fundId: VCE3, kind: 'distribution' as const, dueDate: '2027-01-15' }
    expect(
      refusal(await announceEvent(kit.db, w, { ...base, dueDate: '2026-12-01' })),
    ).toMatchObject({ status: 400, fields: { dueDate: 'past' } })
    expect(
      refusal(await announceEvent(kit.db, w, { ...base, dueDate: '2027-02-30' })),
    ).toMatchObject({ status: 400, fields: { dueDate: 'invalid' } })
    const growthClass = (
      await kit.db
        .select({ id: t.shareClass.id })
        .from(t.shareClass)
        .where(eq(t.shareClass.fundId, SCALE_UP_IV))
    )[0]?.id as string
    expect(
      refusal(await announceEvent(kit.db, w, { ...base, shareClassId: growthClass })),
    ).toMatchObject({ fields: { shareClassId: 'unknown' } })
    // VCE 3 is paid in full at subscription: no commitment, so no call (foundations 14).
    expect(
      refusal(await announceEvent(kit.db, w, { ...base, kind: 'capital_call' })),
    ).toMatchObject({ fields: { kind: 'no_commitment' } })
    expect(
      refusal(
        await announceEvent(kit.db, w, {
          ...base,
          amount: { basis: 'commitment_share', commitmentShareBp: 500 },
        }),
      ),
    ).toMatchObject({ fields: { 'amount.basis': 'per_unit_expected' } })
    expect(
      refusal(
        await announceEvent(kit.db, w, {
          ...base,
          amount: { basis: 'per_unit', perUnit: '0.000000' },
        }),
      ),
    ).toMatchObject({ fields: { 'amount.perUnit': 'invalid' } })
    expect(
      refusal(
        await announceEvent(kit.db, w, {
          ...base,
          kind: 'assembly',
          amount: { basis: 'per_unit', perUnit: '1' },
        }),
      ),
    ).toMatchObject({ fields: { amount: 'not_for_assembly' } })
    expect(
      refusal(
        await announceEvent(kit.db, w, {
          fundId: SCALE_UP_IV,
          kind: 'capital_call',
          dueDate: '2027-01-15',
          shareClassId: growthClass,
        }),
      ),
    ).toMatchObject({ fields: { shareClassId: 'not_for_call' } })
    // A holder's own document is never a fund's notice, nor one kept for the staff, nor one not
    // published, nor another fund's.
    for (const noticeDocumentId of [
      await kit.personalDocument(),
      await notice(VCE3, { visibility: 'staff_only' }),
      await notice(VCE3, { publishedAt: null }),
      await notice(SCALE_UP_IV),
    ])
      expect(refusal(await announceEvent(kit.db, w, { ...base, noticeDocumentId }))).toMatchObject({
        fields: { noticeDocumentId: 'unknown' },
      })
    // An id that is no id is unknown, never an error of the database.
    for (const [field, input] of [
      ['fundId', { ...base, fundId: 'nope' }],
      ['shareClassId', { ...base, shareClassId: 'nope' }],
      ['noticeDocumentId', { ...base, noticeDocumentId: 'nope' }],
    ] as const)
      expect(refusal(await announceEvent(kit.db, w, input))).toMatchObject({
        status: 400,
        fields: { [field]: 'unknown' },
      })
  })

  it('tells the holders and their adviser, with no amount and no fund in what leaves', async () => {
    // A grant revoked, ended or not yet begun tells no one.
    const lapsed = [randomUUID(), randomUUID(), randomUUID()]
    await kit.db.insert(t.appUser).values(
      lapsed.map((id, i) => ({
        id,
        email: `lapsed-${i}@example.test`,
        audience: 'investor' as const,
        displayName: `lapsed ${i}`,
      })),
    )
    const day = 86_400_000
    await kit.db.insert(t.accessGrant).values(
      [
        { revokedAt: new Date(NOW.getTime() - day) },
        { startsAt: new Date(NOW.getTime() - 9 * day), endsAt: new Date(NOW.getTime() - day) },
        { startsAt: new Date(NOW.getTime() + day) },
      ].map((when, i) => ({
        userId: lapsed[i] as string,
        scope: 'holder' as const,
        holderId: CLIENT_HOLDER,
        role: 'viewer' as const,
        ...when,
      })),
    )
    const e = value(
      await announceEvent(kit.db, await middle(), {
        fundId: VCE3,
        kind: 'distribution',
        dueDate: '2027-01-15',
      }),
    )
    expect([e.status, e.announcedOn, e.amountBasis]).toEqual(['announced', '2026-12-02', null])
    const to = await told(e.id)
    expect(to.includes(PEOPLE.client)).toBe(true)
    expect(to.includes(PEOPLE.adviser)).toBe(true)
    // Staff are never told by N17; the middle office, who entered it, least of all.
    expect(to.includes(PEOPLE.middle)).toBe(false)
    expect(lapsed.some((id) => to.includes(id))).toBe(false)
    const lapsedMail = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(inArray(t.outboxMessage.recipientUserId, lapsed))
    expect(lapsedMail.length).toBe(0)
    const mail = await kit.db
      .select({ template: t.outboxMessage.template, params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, PEOPLE.client),
          eq(t.outboxMessage.channel, 'email'),
        ),
      )
    // Each side opens its own calendar (INV-27, PAR-27).
    const targets = await kit.db
      .select({ to: t.notification.recipientUserId, target: t.notification.target })
      .from(t.notification)
      .where(eq(t.notification.subjectId, e.id))
    expect(targets.find((n) => n.to === PEOPLE.client)?.target).toBe(EVENT_TARGETS.investor)
    expect(targets.find((n) => n.to === PEOPLE.adviser)?.target).toBe(EVENT_TARGETS.partner)
    const ours = mail.filter((m) => m.params.target === EVENT_TARGETS.investor)
    expect(ours.map((m) => m.template).includes('notice.E10')).toBe(true)
    expect(JSON.stringify(ours[0]?.params).includes('VCE')).toBe(false)
    expect(await actions(e.id)).toEqual(['fund_event.announced'])
  })
})

describe('a distribution', () => {
  it('is confirmed per unit held, its payments sent one by one or all at once, and paid to the ledger', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-15',
      }),
    )
    const amount = { basis: 'per_unit', perUnit: '1.255' }
    // A call's basis on a distribution is refused.
    expect(
      refusal(
        await confirmEvent(kit.db, w, e.id, {
          amount: { basis: 'commitment_share', commitmentShareBp: 10 },
        }),
      ),
    ).toMatchObject({ fields: { 'amount.basis': 'per_unit_expected' } })
    const preview = value(await previewConfirmation(kit.db, w, e.id, amount))
    const held = await kit.db.select().from(t.position).where(eq(t.position.shareClassId, VCE3_A))
    const holding = held.filter((p) => p.unitsScaled > 0)
    expect(preview.holders).toBe(new Set(holding.map((p) => p.holderId)).size)
    expect(preview.holders > 1).toBe(true)
    const client = holding.find((p) => p.holderId === CLIENT_HOLDER)
    const line = preview.lines.find((l) => l.holderId === CLIENT_HOLDER)
    expect(line?.amount).toBe(perUnitCents(client?.unitsScaled as number, 3, '1.255'))
    expect(line?.holderName.length ? 'named' : 'unnamed').toBe('named')
    // A preview writes nothing.
    expect((await eventRow(e.id))?.status).toBe('announced')
    expect(await entitlements(e.id)).toEqual([])

    // The notice is required to confirm (BO-82).
    expect(refusal(await confirmEvent(kit.db, w, e.id, { amount }))).toMatchObject({
      fields: { noticeDocumentId: 'required' },
    })
    const noticeId = await notice(VCE3)
    const confirmed = value(
      await confirmEvent(kit.db, w, e.id, { amount, noticeDocumentId: noticeId }),
    )
    expect(confirmed.noticeDocumentId).toBe(noticeId)
    // Filed in each holder's documents: a personal copy of the same file, recorded.
    const copies = await kit.db
      .select()
      .from(t.document)
      .where(
        and(eq(t.document.source, 'fund_event'), eq(t.document.title, 'Avis de démonstration')),
      )
    expect(copies.map((d) => d.holderId).sort()).toEqual(
      [...new Set(holding.map((p) => p.holderId))].sort(),
    )
    expect(
      copies.every(
        (d) =>
          d.class === 'personal' &&
          d.visibility === 'holder' &&
          d.fundId === VCE3 &&
          d.storageKey.startsWith('test/notice-') &&
          d.publishedAt !== null,
      ),
    ).toBe(true)
    const filed = await kit.db
      .select({ subjectId: t.timelineEvent.subjectId, holderId: t.timelineEvent.holderId })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'document.filed'))
    expect(
      copies.every((d) => filed.some((f) => f.subjectId === d.id && f.holderId === d.holderId)),
    ).toBe(true)
    expect([confirmed.status, confirmed.perUnit, confirmed.amountBasis]).toEqual([
      'confirmed',
      '1.255000',
      'per_unit',
    ])
    const rows = await kit.db
      .select()
      .from(t.eventEntitlement)
      .where(eq(t.eventEntitlement.fundEventId, e.id))
    expect(rows.length).toBe(preview.lines.length)
    // Every unit of the seed was bought by an adviser's order.
    expect(rows.every((r) => r.origin === 'advised' && r.commitmentId === null)).toBe(true)
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(preview.total)
    // Confirmed once only.
    expect(
      refusal(await confirmEvent(kit.db, w, e.id, { amount, noticeDocumentId: noticeId })),
    ).toMatchObject({ status: 409 })
    expect(
      (await told(e.id)).filter((to) => to === PEOPLE.client).length,
      'announced, then confirmed',
    ).toBe(2)
    // One payment to send per entitlement (6.5), listed in BO-80.
    const toSend = await entitlements(e.id)
    expect(toSend.length).toBe(rows.length)
    expect(
      toSend.every(
        (r) =>
          r.payment.direction === 'outgoing' &&
          r.payment.status === 'expected' &&
          r.payment.expectedAmount === r.ent.amount &&
          r.payment.reference.startsWith('DEMO-DISTRIB-') &&
          r.payment.dedicatedIban === null &&
          r.payment.subscriptionId === null,
      ),
    ).toBe(true)
    expect(new Set(toSend.map((r) => r.payment.reference)).size).toBe(toSend.length)
    // BO-80 « Simuler l'envoi », row by row: the middle office's only.
    const [first, ...rest] = toSend
    expect((await sendPayment(kit.db, await kit.client(), first?.payment.id as string)).ok).toBe(
      false,
    )
    const sent = value(await sendPayment(kit.db, w, first?.payment.id as string))
    expect([sent.status, sent.sentAt?.toISOString()]).toEqual(['sent', NOW.toISOString()])
    expect(refusal(await sendPayment(kit.db, w, first?.payment.id as string))).toMatchObject({
      status: 409,
    })
    expect((await eventRow(e.id))?.status, 'payments still to send').toBe('confirmed')
    // « Payer la distribution » sends the rest at once.
    expect((await payDistribution(kit.db, await kit.client(), e.id)).ok).toBe(false)
    value(await payDistribution(kit.db, w, e.id))
    expect(rest.length > 0).toBe(true)
    const paid = await eventRow(e.id)
    expect([paid?.status, paid?.closedAt?.toISOString()]).toEqual(['paid', NOW.toISOString()])
    // « Payée. Le 04/12/2026, par Sarah B. » (D3 v153): who paid it.
    expect(value(await getFundEvent(kit.db, w.rights, e.id, NOW)).closedBy?.id).toBe(PEOPLE.middle)
    const after = await entitlements(e.id)
    expect(after.every((r) => r.payment.status === 'sent' && r.payment.sentAt !== null)).toBe(true)
    const ops = await kit.db
      .select()
      .from(t.operation)
      .where(
        inArray(
          t.operation.id,
          after.map((r) => r.ent.operationId as string),
        ),
      )
    expect(ops.length).toBe(after.length)
    expect(
      ops.every(
        (o) =>
          o.type === 'distribution' &&
          o.unitsScaled === 0 &&
          o.amount === after.find((r) => r.ent.operationId === o.id)?.ent.amount,
      ),
    ).toBe(true)
    expect(refusal(await payDistribution(kit.db, w, e.id))).toMatchObject({ status: 409 })
    // Paid, it is no longer cancelled.
    expect(refusal(await cancelEvent(kit.db, w, e.id, 'Trop tard'))).toMatchObject({
      status: 409,
    })
    expect(await actions(e.id)).toEqual([
      'fund_event.announced',
      'fund_event.confirmed',
      'fund_event.paid',
    ])
  })

  it('may be cancelled while no payment has left, never after', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-16',
        amount: { basis: 'per_unit', perUnit: '0.5' },
        noticeDocumentId: await notice(VCE3),
      }),
    )
    expect(e.perUnit).toBe('0.500000')
    // The notice announced serves at the confirmation.
    value(await confirmEvent(kit.db, w, e.id, { amount: { basis: 'per_unit', perUnit: '0.5' } }))
    const rows = await entitlements(e.id)
    value(await cancelEvent(kit.db, w, e.id, 'Distribution reportée'))
    expect((await entitlements(e.id)).every((r) => r.payment.status === 'cancelled')).toBe(true)
    expect((await eventRow(e.id))?.status).toBe('cancelled')
    const [cancelled] = await kit.db
      .select({ after: t.timelineEvent.after, reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, e.id),
          eq(t.timelineEvent.action, 'fund_event.cancelled'),
        ),
      )
    expect(cancelled).toEqual({
      after: { status: 'cancelled', payments: rows.length },
      reason: 'Distribution reportée',
    })
    // Nothing leaves for it any more.
    expect(refusal(await sendPayment(kit.db, w, rows[0]?.payment.id as string))).toMatchObject({
      status: 409,
    })

    // Once a payment has left, the distribution is no longer cancelled (D3: « Aucun n'est
    // parti »), and nothing moves.
    const other = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-17',
        amount: { basis: 'per_unit', perUnit: '0.25' },
        noticeDocumentId: await notice(VCE3),
      }),
    )
    value(
      await confirmEvent(kit.db, w, other.id, { amount: { basis: 'per_unit', perUnit: '0.25' } }),
    )
    const [first] = await entitlements(other.id)
    value(await sendPayment(kit.db, w, first?.payment.id as string))
    expect(refusal(await cancelEvent(kit.db, w, other.id, 'Erreur de saisie'))).toMatchObject({
      fields: { event: 'payments_moved' },
    })
    expect((await eventRow(other.id))?.status).toBe('confirmed')
    expect(
      (await entitlements(other.id)).filter((r) => r.payment.status === 'cancelled').length,
    ).toBe(0)
  })

  it('is split by the origin of the units, and the firm told only of what it reads', async () => {
    const w = await middle()
    // A fixture: the units of QP 2020 bought by direct orders, not shown to the firm (24 a, b).
    const ops = await kit.db
      .select({ subscriptionId: t.operation.subscriptionId })
      .from(t.operation)
      .where(and(eq(t.operation.shareClassId, QP2020_A), eq(t.operation.type, 'subscription')))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(
        inArray(
          t.subscription.id,
          ops.map((o) => o.subscriptionId as string),
        ),
      )
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: seedId('fund', 'qorval-patrimoine-2020'),
        shareClassId: QP2020_A,
        kind: 'distribution',
        dueDate: '2027-03-10',
      }),
    )
    expect((await told(e.id)).includes(PEOPLE.client)).toBe(true)
    expect((await told(e.id)).includes(PEOPLE.adviser), 'the firm reads none of it').toBe(false)
    // Confirmed while she hides them: still not told, and her copy of the notice is not the
    // firm's to read, as the fund's own notice is not.
    const qp2020 = seedId('fund', 'qorval-patrimoine-2020')
    const noticeId = await notice(qp2020, { title: 'Avis QP 2020' })
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '2' },
        noticeDocumentId: noticeId,
      }),
    )
    const rows = await entitlements(e.id)
    expect(rows.length > 0 && rows.every((r) => r.ent.origin === 'direct')).toBe(true)
    expect((await told(e.id)).includes(PEOPLE.adviser)).toBe(false)
    const [copy] = await kit.db
      .select({ id: t.document.id, subscriptionId: t.document.subscriptionId })
      .from(t.document)
      .where(and(eq(t.document.title, 'Avis QP 2020'), eq(t.document.holderId, CLIENT_HOLDER)))
    expect(typeof copy?.subscriptionId).toBe('string')
    const adviser = (await kit.adviser()).rights
    const reads = async (id: string) =>
      (await authorize(kit.db, adviser, 'document.read', { kind: 'document', id })).allowed
    expect([await reads(noticeId), await reads(copy?.id as string)]).toEqual([false, false])
    // She shows her direct orders now: the firm reads her copy, and is told of what follows.
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: true })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    expect(await reads(copy?.id as string)).toBe(true)
    // The event a copy notifies (#660): the holder's side and the back office read it, the firm
    // reads the copy without it.
    const eventOf = async (rights: typeof adviser) =>
      value(await listDocuments(kit.db, rights, CLIENT_HOLDER)).find((d) => d.id === copy?.id) as
        | Record<string, unknown>
        | undefined
    const [hers, staff, firm] = [
      await eventOf((await kit.client()).rights),
      await eventOf(w.rights),
      await eventOf(adviser),
    ]
    expect([hers?.fundEventId, staff?.fundEventId]).toEqual([e.id, e.id])
    expect([typeof firm?.id, firm !== undefined && 'fundEventId' in firm]).toEqual([
      'string',
      false,
    ])
    value(await cancelEvent(kit.db, w, e.id, 'Distribution reportée'))
    expect((await told(e.id)).filter((to) => to === PEOPLE.adviser).length).toBe(1)
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: false })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'advised' })
      .where(
        inArray(
          t.subscription.id,
          ops.map((o) => o.subscriptionId as string),
        ),
      )
  })
})

describe('a distribution of units of both origins', () => {
  it('is one line of the ledger per holder and class, its amount the sum of both', async () => {
    const w = await middle()
    // A fixture: one of two subscriptions of a holder in one class made direct, the other kept.
    const [pair] = (
      await kit.db.execute<{
        holder_id: string
        share_class_id: string
        fund_id: string
        subs: string[]
      }>(
        sql`SELECT o.holder_id, o.share_class_id, c.fund_id,
                   array_agg(o.subscription_id::text ORDER BY o.value_date, o.id) AS subs
              FROM app.operation o JOIN app.share_class c ON c.id = o.share_class_id
             WHERE o.type = 'subscription' AND o.subscription_id IS NOT NULL
             GROUP BY o.holder_id, o.share_class_id, c.fund_id
            HAVING count(*) >= 2 LIMIT 1`,
      )
    ).rows
    if (!pair) throw new Error('fixture: no holder with two subscriptions in one class')
    const direct = pair.subs[0] as string
    const [was] = await kit.db
      .select({ channel: t.subscription.channel })
      .from(t.subscription)
      .where(eq(t.subscription.id, direct))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, direct))
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: pair.fund_id,
        shareClassId: pair.share_class_id,
        kind: 'distribution',
        dueDate: '2027-04-12',
      }),
    )
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '3' },
        noticeDocumentId: await notice(pair.fund_id, { title: 'Avis deux origines' }),
      }),
    )
    const own = (await entitlements(e.id)).filter((r) => r.ent.holderId === pair.holder_id)
    expect(own.map((r) => r.ent.origin).sort()).toEqual(['advised', 'direct'])
    // Sent one by one, as BO-80 does: the second adds to the first's line.
    for (const r of own) value(await sendPayment(kit.db, w, r.payment?.id as string))
    const after = await entitlements(e.id)
    const lines = new Set(
      after.filter((r) => r.ent.holderId === pair.holder_id).map((r) => r.ent.operationId),
    )
    expect(lines.size).toBe(1)
    const [op] = await kit.db
      .select({ amount: t.operation.amount, type: t.operation.type })
      .from(t.operation)
      .where(eq(t.operation.id, [...lines][0] as string))
    expect(op).toEqual({
      type: 'distribution',
      amount: own.reduce((sum, r) => sum + r.ent.amount, 0),
    })
    await kit.db
      .update(t.subscription)
      .set({ channel: was?.channel ?? 'advised' })
      .where(eq(t.subscription.id, direct))
  })
})

describe('a capital call', () => {
  it('is a share of each commitment, refused above it, and paid once every transfer is matched', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-01-20',
      }),
    )
    const noticeDocumentId = await notice(SCALE_UP_IV)
    // LP 2 has 10 000 000 € committed, 3 000 000 € called: 80 % more would pass it.
    expect(
      refusal(
        await confirmEvent(kit.db, w, e.id, {
          amount: { basis: 'commitment_share', commitmentShareBp: 8_000 },
          noticeDocumentId,
        }),
      ),
    ).toMatchObject({ fields: { amount: 'above_commitment' } })
    const preview = value(
      await previewConfirmation(kit.db, w, e.id, {
        basis: 'commitment_share',
        commitmentShareBp: 8_000,
      }),
    )
    expect(preview.aboveCommitment).toEqual([LP2_GROWTH])
    // « Déjà appelé » (D3 v153): 3 000 000 € called, and the seed's call of 1 000 000 € awaited.
    const lp2 = preview.lines.find((l) => l.commitmentId === LP2_GROWTH)
    expect([lp2?.commitmentAmount, lp2?.calledBefore]).toEqual([1_000_000_000, 400_000_000])

    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'commitment_share', commitmentShareBp: 1_250 },
        noticeDocumentId,
      }),
    )
    const [row] = await entitlements(e.id)
    expect([
      row?.ent.holderId,
      row?.ent.commitmentId,
      row?.ent.origin,
      row?.ent.commitmentAmount,
      row?.ent.amount,
      row?.payment.direction,
      row?.payment.method,
      row?.payment.reference.startsWith('DEMO-APPEL-'),
    ]).toEqual([
      LP2_VIE,
      LP2_GROWTH,
      null,
      1_000_000_000,
      125_000_000,
      'incoming',
      'transfer',
      true,
    ])
    // The holder's copy of the notice names the call it notifies (#660), and only that holder's.
    const copies = await kit.db
      .select({ holderId: t.document.holderId, class: t.document.class })
      .from(t.document)
      .where(eq(t.document.fundEventId, e.id))
    expect(copies).toEqual([{ holderId: LP2_VIE, class: 'personal' }])
    // The transfer instructions: an IBAN of its own, visibly fictitious (rule 9).
    const iban = row?.payment.dedicatedIban as string
    expect([iban.startsWith('FR00 0000 0000'), passesIbanCheck(iban)]).toEqual([true, false])
    // Only the middle office simulates the transfer.
    expect(
      (await simulateCallPayment(kit.db, await kit.client(), row?.payment.id as string)).ok,
    ).toBe(false)
    const matched = value(await simulateCallPayment(kit.db, w, row?.payment.id as string))
    expect([matched.status, matched.receivedAmount]).toEqual(['matched', 125_000_000])
    const [commitment] = await kit.db
      .select({ called: t.commitment.calledAmount })
      .from(t.commitment)
      .where(eq(t.commitment.id, LP2_GROWTH))
    expect(commitment?.called).toBe(300_000_000 + 125_000_000)
    expect((await eventRow(e.id))?.status).toBe('paid')
    const [op] = await kit.db
      .select()
      .from(t.operation)
      .where(eq(t.operation.id, (await entitlements(e.id))[0]?.ent.operationId as string))
    // Scale-up IV publishes no NAV the demo reads: the call issues no units (#596).
    expect([op?.type, op?.amount, op?.holderId, op?.unitsScaled, op?.navValue]).toEqual([
      'capital_call',
      125_000_000,
      LP2_VIE,
      0,
      null,
    ])
    expect(refusal(await simulateCallPayment(kit.db, w, row?.payment.id as string))).toMatchObject({
      status: 409,
    })
    // Paid, it is no longer cancelled.
    expect(refusal(await cancelEvent(kit.db, w, e.id, 'Trop tard'))).toMatchObject({
      status: 409,
    })
    // 4 250 000 € called, and the seed's call of 1 000 000 € still expected: 50 % more would pass
    // the commitment, though the amount called alone would not.
    const next = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-02-01',
      }),
    )
    const half = { basis: 'commitment_share', commitmentShareBp: 5_000 }
    expect(value(await previewConfirmation(kit.db, w, next.id, half)).aboveCommitment).toEqual([
      LP2_GROWTH,
    ])
    value(await cancelEvent(kit.db, w, next.id, 'Saisie de test'))
  })

  it('never files a notice for a holder the event does not concern (#660)', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-01-25',
      }),
    )
    const noticeDocumentId = await notice(SCALE_UP_IV)
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'commitment_share', commitmentShareBp: 100 },
        noticeDocumentId,
      }),
    )
    const row = (await eventRow(e.id)) as typeof t.fundEvent.$inferSelect
    // The retail client holds no commitment to Scale-up IV: no entitlement, so no copy.
    await expect(
      kit.db.transaction((tx) =>
        fileNotice(tx, w, row, noticeDocumentId, [{ holderId: CLIENT_HOLDER, origin: null }]),
      ),
    ).rejects.toThrow('does not concern')
    // Nor beside a holder it concerns: the whole filing is refused.
    const mixed = [
      { holderId: LP2_VIE, origin: null },
      { holderId: CLIENT_HOLDER, origin: null },
    ] as const
    await expect(
      kit.db.transaction((tx) => fileNotice(tx, w, row, noticeDocumentId, mixed)),
    ).rejects.toThrow('does not concern')
    // Called alone, it checks what the confirmation checked: the manager, and the fund's notice.
    const client = await kit.client()
    const lp2 = [{ holderId: LP2_VIE, origin: null }] as const
    await expect(
      kit.db.transaction((tx) => fileNotice(tx, client, row, noticeDocumentId, lp2)),
    ).rejects.toThrow('right to manage')
    const elsewhere = await notice(VCE3)
    await expect(
      kit.db.transaction((tx) => fileNotice(tx, w, row, elsewhere, lp2)),
    ).rejects.toThrow('fund')
    // The event as stored: filed once, and only once confirmed.
    await expect(
      kit.db.transaction((tx) => fileNotice(tx, w, row, noticeDocumentId, lp2)),
    ).rejects.toThrow('already filed')
    const announced = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-01-26',
      }),
    )
    await expect(
      kit.db.transaction((tx) =>
        fileNotice(tx, w, { ...row, id: announced.id }, noticeDocumentId, lp2),
      ),
    ).rejects.toThrow('no confirmed event')
    value(await cancelEvent(kit.db, w, announced.id, 'Saisie de test'))
    const theirs = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.fundEventId, e.id), eq(t.document.holderId, CLIENT_HOLDER)))
    expect(theirs).toEqual([])
    // A notice names only a holder's copy: the fund's own is refused by the schema.
    const constraint = await kit.db
      .update(t.document)
      .set({ fundEventId: e.id })
      .where(eq(t.document.id, noticeDocumentId))
      .then(
        () => 'updated',
        (error) => (error as { cause?: { constraint?: string } }).cause?.constraint,
      )
    expect(constraint).toBe('document_fund_event_personal')
    // Nor a firm's own file: only `personal` carries it.
    const [firm] = await kit.db.select({ id: t.organisation.id }).from(t.organisation).limit(1)
    const firmRefused = await kit.db
      .insert(t.document)
      .values({
        class: 'firm',
        category: 'notice',
        title: 'Pièce de cabinet',
        adviserFirmId: firm?.id as string,
        fundEventId: e.id,
        visibility: 'staff_only',
        storageKey: `test/firm-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '1'.repeat(64),
        source: 'test',
      })
      .then(
        () => 'inserted',
        (error) => (error as { cause?: { constraint?: string } }).cause?.constraint,
      )
    expect(firmRefused).toBe('document_fund_event_personal')
    value(await cancelEvent(kit.db, w, e.id, 'Saisie de test'))
  })

  it('takes each commitment apart: a holder committed twice has two entitlements', async () => {
    const w = await middle()
    // A fixture: LP 2 commits a second time to the fund, by an order of its own on a second
    // class of the fund, after the first in order.
    const [cls] = await kit.db
      .insert(t.shareClass)
      .values({
        fundId: SCALE_UP_IV,
        code: 'ZZ',
        currency: 'EUR',
        subscriberKinds: ['legal_person'],
        unitDecimals: 3,
      })
      .returning({ id: t.shareClass.id })
    const [template] = await kit.db.select().from(t.subscription).limit(1)
    if (!template || !cls) throw new Error('no order to copy')
    const [order] = await kit.db
      .insert(t.subscription)
      .values({
        ...template,
        id: randomUUID(),
        reference: 'SOUS-TEST-COMMIT2',
        holderId: LP2_VIE,
        fundId: SCALE_UP_IV,
        shareClassId: cls.id,
      })
      .returning({ id: t.subscription.id, shareClassId: t.subscription.shareClassId })
    const [second] = await kit.db
      .insert(t.commitment)
      .values({
        holderId: LP2_VIE,
        fundId: SCALE_UP_IV,
        committedAmount: 200_000_000,
        calledAmount: 0,
        subscriptionId: order?.id ?? null,
      })
      .returning({ id: t.commitment.id })
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-02-10',
      }),
    )
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'commitment_share', commitmentShareBp: 500 },
        noticeDocumentId: await notice(SCALE_UP_IV),
      }),
    )
    const rows = await entitlements(e.id)
    const own = rows.filter((r) => r.ent.holderId === LP2_VIE)
    expect(own.map((r) => [r.ent.commitmentId, r.ent.amount]).sort()).toEqual(
      [
        [LP2_GROWTH, 50_000_000],
        [second?.id, 10_000_000],
      ].sort(),
    )
    const before = await kit.db
      .select({ id: t.commitment.id, called: t.commitment.calledAmount })
      .from(t.commitment)
      .where(eq(t.commitment.holderId, LP2_VIE))
    for (const r of rows) value(await simulateCallPayment(kit.db, w, r.payment.id))
    const after = await kit.db
      .select({ id: t.commitment.id, called: t.commitment.calledAmount })
      .from(t.commitment)
      .where(eq(t.commitment.holderId, LP2_VIE))
    // Each commitment is raised by its own share, never by the other's.
    for (const r of own)
      expect(
        (after.find((c) => c.id === r.ent.commitmentId)?.called ?? 0) -
          (before.find((c) => c.id === r.ent.commitmentId)?.called ?? 0),
      ).toBe(r.ent.amount)
    // The operation of the second is on the class its order subscribed, when it has one.
    const ops = await kit.db
      .select({ id: t.operation.id, shareClassId: t.operation.shareClassId })
      .from(t.operation)
      .where(
        inArray(
          t.operation.id,
          (await entitlements(e.id)).map((r) => r.ent.operationId as string),
        ),
      )
    const secondOp = (await entitlements(e.id)).find((r) => r.ent.commitmentId === second?.id)
    expect(ops.find((o) => o.id === secondOp?.ent.operationId)?.shareClassId).toBe(cls.id)
    // The first, entered without an order, on the fund's first class.
    const firstOp = (await entitlements(e.id)).find((r) => r.ent.commitmentId === LP2_GROWTH)
    expect(ops.find((o) => o.id === firstOp?.ent.operationId)?.shareClassId).not.toBe(cls.id)
    expect((await eventRow(e.id))?.status).toBe('paid')
  })

  it('cannot be cancelled once a transfer is received, and cancels its payments before', async () => {
    const w = await middle()
    // A second holder on the fund, as a fixture: one transfer received, one still expected.
    await kit.db.insert(t.commitment).values({
      holderId: CLIENT_HOLDER,
      fundId: SCALE_UP_IV,
      committedAmount: 10_000_000,
      calledAmount: 0,
    })
    const amount = { basis: 'commitment_share', commitmentShareBp: 1_000 }
    const first = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-03-01',
      }),
    )
    value(
      await confirmEvent(kit.db, w, first.id, {
        amount,
        noticeDocumentId: await notice(SCALE_UP_IV),
      }),
    )
    const rows = await entitlements(first.id)
    const client = rows.find((r) => r.ent.holderId === CLIENT_HOLDER)
    value(await simulateCallPayment(kit.db, w, client?.payment.id as string))
    expect((await eventRow(first.id))?.status, 'transfers still expected').toBe('confirmed')
    expect(refusal(await cancelEvent(kit.db, w, first.id, 'Erreur de saisie'))).toMatchObject({
      fields: { event: 'payments_moved' },
    })

    const second = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2027-04-01',
      }),
    )
    value(
      await confirmEvent(kit.db, w, second.id, {
        amount,
        noticeDocumentId: await notice(SCALE_UP_IV),
      }),
    )
    expect(refusal(await cancelEvent(kit.db, w, second.id, ' '))).toMatchObject({
      fields: { reason: 'invalid' },
    })
    const cancelled = value(await cancelEvent(kit.db, w, second.id, 'Appel reporté'))
    expect([cancelled.status, cancelled.cancelReason, cancelled.cancelledBy]).toEqual([
      'cancelled',
      'Appel reporté',
      PEOPLE.middle,
    ])
    expect((await entitlements(second.id)).every((r) => r.payment.status === 'cancelled')).toBe(
      true,
    )
    // Told three times: announced, confirmed, cancelled.
    expect((await told(second.id)).filter((to) => to === PEOPLE.client).length).toBe(3)
    expect(refusal(await cancelEvent(kit.db, w, second.id, 'Encore'))).toMatchObject({
      status: 409,
    })
  })
})

describe('an assembly', () => {
  it('has no amount and ends held', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, { fundId: VCE3, kind: 'assembly', dueDate: '2027-06-10' }),
    )
    expect(
      refusal(await confirmEvent(kit.db, w, e.id, { amount: { basis: 'per_unit', perUnit: '1' } })),
    ).toMatchObject({ status: 409 })
    expect(refusal(await payDistribution(kit.db, w, e.id))).toMatchObject({ status: 409 })
    // Held once its day has come, not before (D3 frame 112).
    expect(refusal(await holdAssembly(kit.db, w, e.id))).toMatchObject({
      fields: { dueDate: 'not_yet' },
    })
    // Its holders convoked, each told (« Prévenu »).
    const read = value(await getFundEvent(kit.db, w.rights, e.id, NOW))
    expect(read.convoked.length > 1).toBe(true)
    expect(read.convoked.find((c) => c.holder.id === CLIENT_HOLDER)?.told).toBe(true)
    const today = value(
      await announceEvent(kit.db, w, { fundId: VCE3, kind: 'assembly', dueDate: '2026-12-02' }),
    )
    expect(value(await getFundEvent(kit.db, w.rights, today.id, NOW)).closedBy).toBe(null)
    const held = value(await holdAssembly(kit.db, w, today.id))
    expect([held.status, held.closedAt?.toISOString()]).toEqual(['held', NOW.toISOString()])
    // « Marquée le 12/11/2026, par Sarah B. » (D3 v153): who marked it.
    expect(value(await getFundEvent(kit.db, w.rights, today.id, NOW)).closedBy?.id).toBe(
      PEOPLE.middle,
    )
    expect(refusal(await holdAssembly(kit.db, w, today.id))).toMatchObject({ status: 409 })
  })

  it('may be cancelled while announced, and its holders are told', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, { fundId: VCE3, kind: 'assembly', dueDate: '2027-06-11' }),
    )
    const cancelled = value(await cancelEvent(kit.db, w, e.id, 'Assemblée reportée'))
    expect(cancelled.status).toBe('cancelled')
    expect((await told(e.id)).filter((to) => to === PEOPLE.client).length).toBe(2)
  })
})

describe('what the back office reads', () => {
  it('lists events to come and past, one event with its holders, and the payments to send', async () => {
    const w = await middle()
    const call = value(
      await announceEvent(kit.db, w, {
        fundId: SCALE_UP_IV,
        kind: 'capital_call',
        dueDate: '2026-12-10',
      }),
    )
    value(
      await confirmEvent(kit.db, w, call.id, {
        amount: { basis: 'commitment_share', commitmentShareBp: 100 },
        noticeDocumentId: await notice(SCALE_UP_IV),
      }),
    )
    const coming = value(await listFundEvents(kit.db, w.rights, { when: 'coming', limit: 200 }))
    const listed = coming.items.find((i) => i.id === call.id)
    // Two holders, three commitments: LP 2's two and the client's.
    expect([listed?.status, listed?.holders, listed?.open, listed?.example]).toEqual([
      'confirmed',
      2,
      3,
      false,
    ])
    // Soonest first.
    const days = coming.items.map((i) => i.dueDate)
    expect(days).toEqual([...days].sort())
    const past = value(await listFundEvents(kit.db, w.rights, { when: 'past', limit: 200 }))
    expect(past.items.every((i) => ['paid', 'held', 'cancelled'].includes(i.status))).toBe(true)
    expect(past.items.length > 0).toBe(true)
    // Paged: one at a time reads the same events in the same order.
    const first = value(await listFundEvents(kit.db, w.rights, { when: 'coming', limit: 1 }))
    const second = value(
      await listFundEvents(kit.db, w.rights, { when: 'coming', limit: 1, cursor: first.next }),
    )
    expect([first.items[0]?.id, second.items[0]?.id]).toEqual(
      coming.items.slice(0, 2).map((i) => i.id),
    )

    // Read after its day: both transfers are late.
    const late = value(
      await getFundEvent(kit.db, w.rights, call.id, new Date('2026-12-11T09:00:00Z')),
    )
    expect(late.entitlements.map((l) => l.payment?.late)).toEqual([true, true, true])
    expect(late.late).toBe(3)
    const onTime = value(await getFundEvent(kit.db, w.rights, call.id, NOW))
    expect(onTime.late).toBe(0)
    expect(onTime.entitlements.every((l) => l.holder.name.length > 0)).toBe(true)

    expect(
      value(await eventAudience(kit.db, w.rights, { fundId: VCE3, kind: 'distribution' })).holders >
        1,
    ).toBe(true)
    expect(
      value(await eventAudience(kit.db, w.rights, { fundId: SCALE_UP_IV, kind: 'capital_call' })),
    ).toEqual({ holders: 2, advisers: 1, firms: 1 })

    const sent = value(await listPaymentsToSend(kit.db, w.rights, { status: 'sent' })).items
    expect(sent.length > 0).toBe(true)
    expect(sent.every((p) => p.sentAt !== null)).toBe(true)
    // The distributions sent above, beside the seed's statements paid, each with who sent it.
    const distributions = sent.filter((p) => p.object === 'distribution')
    expect(distributions.length > 0).toBe(true)
    expect(
      distributions.every(
        (p) => p.event?.kind === 'distribution' && p.sentBy?.id === PEOPLE.middle,
      ),
    ).toBe(true)
    // Paged by cursor: one at a time reads the same payments in the same order.
    for (const status of ['expected', 'sent']) {
      const all = value(await listPaymentsToSend(kit.db, w.rights, { status, limit: 100 }))
      const one = value(await listPaymentsToSend(kit.db, w.rights, { status, limit: 1 }))
      const two = value(
        await listPaymentsToSend(kit.db, w.rights, { status, limit: 1, cursor: one.next }),
      )
      expect([one.items[0]?.id, two.items[0]?.id]).toEqual(all.items.slice(0, 2).map((p) => p.id))
    }
    // « État » and « Paiement en retard » (D3 frame 106).
    const confirmedOnly = value(
      await listFundEvents(kit.db, w.rights, { when: 'coming', status: 'confirmed', limit: 100 }),
    )
    expect(confirmedOnly.items.every((i) => i.status === 'confirmed')).toBe(true)
    expect(
      refusal(await listFundEvents(kit.db, w.rights, { when: 'coming', status: 'paid' })),
    ).toMatchObject({ fields: { status: 'invalid' } })
    const lateOnes = value(
      await listFundEvents(
        kit.db,
        w.rights,
        { when: 'coming', late: 'true', limit: 100 },
        new Date('2026-12-11T09:00:00Z'),
      ),
    )
    expect(lateOnes.items.map((i) => i.id).includes(call.id)).toBe(true)
    expect(lateOnes.items.every((i) => i.late > 0)).toBe(true)

    // The middle office's only.
    for (const other of [await kit.client(), await kit.adviser(), await kit.compliance()]) {
      expect((await listFundEvents(kit.db, other.rights)).ok).toBe(false)
      expect((await getFundEvent(kit.db, other.rights, call.id)).ok).toBe(false)
      expect((await listPaymentsToSend(kit.db, other.rights)).ok).toBe(false)
    }
  })
})

describe('the schema', () => {
  const base = () => ({
    fundId: VCE3,
    kind: 'distribution' as const,
    announcedOn: '2026-12-02',
    dueDate: '2027-01-15',
  })
  const refused = async (values: Partial<typeof t.fundEvent.$inferInsert>) => {
    try {
      await kit.db.insert(t.fundEvent).values({ ...base(), ...values })
      return 'inserted'
    } catch (error) {
      const cause = (error as { cause?: { constraint?: string } }).cause
      return cause?.constraint ?? String(error)
    }
  }
  it('keeps the amount to its kind, the statuses to their facts', async () => {
    expect(await refused({ dueDate: '2026-12-01' })).toBe('fund_event_due_after_announced')
    expect(await refused({ kind: 'assembly', amountBasis: 'per_unit', perUnit: '1' })).toBe(
      'fund_event_amount',
    )
    expect(await refused({ amountBasis: 'commitment_share', commitmentShareBp: 100 })).toBe(
      'fund_event_amount',
    )
    expect(await refused({ status: 'confirmed' })).toBe('fund_event_confirmed')
    expect(await refused({ status: 'held', closedAt: NOW })).toBe('fund_event_status_kind')
    expect(
      await refused({
        status: 'paid',
        amountBasis: 'per_unit',
        perUnit: '1',
        confirmedAt: NOW,
      }),
    ).toBe('fund_event_closed')
    expect(
      await refused({ status: 'cancelled', cancelledAt: NOW, cancelledBy: PEOPLE.middle }),
    ).toBe('fund_event_cancelled')
    expect(await refused({})).toBe('inserted')
  })

  it('keeps an entitlement to its basis: units of one origin, or one commitment', async () => {
    const [seeded] = await kit.db
      .select()
      .from(t.eventEntitlement)
      .where(eq(t.eventEntitlement.fundEventId, seedId('fund_event', 'cip10-distribution')))
      .limit(1)
    if (!seeded) throw new Error('no entitlement seeded')
    const { id: _id, ...copy } = seeded
    const insert = async (values: Partial<typeof t.eventEntitlement.$inferInsert>) => {
      try {
        await kit.db.insert(t.eventEntitlement).values({ ...copy, ...values })
        return 'inserted'
      } catch (error) {
        return (error as { cause?: { constraint?: string } }).cause?.constraint ?? String(error)
      }
    }
    expect(await insert({})).toBe('event_entitlement_line_key')
    expect(await insert({ origin: 'direct', amount: 0 })).toBe('event_entitlement_amount')
    expect(await insert({ origin: 'elsewhere' })).toBe('event_entitlement_basis')
    expect(await insert({ origin: null })).toBe('event_entitlement_basis')
    expect(await insert({ origin: 'direct', commitmentId: LP2_GROWTH })).toBe(
      'event_entitlement_basis',
    )
    expect(
      await insert({
        shareClassId: null,
        unitsScaled: null,
        origin: null,
        commitmentAmount: 1,
        commitmentId: null,
      }),
    ).toBe('event_entitlement_basis')
    // One payment each way per entitlement.
    const [own] = await kit.db
      .select()
      .from(t.payment)
      .where(eq(t.payment.entitlementId, seeded.id))
    if (!own) throw new Error('no payment seeded')
    const { id: _p, ...again } = own
    let error = ''
    try {
      await kit.db.insert(t.payment).values({ ...again, reference: `${own.reference}-2` })
    } catch (e) {
      error = (e as { cause?: { constraint?: string } }).cause?.constraint ?? String(e)
    }
    expect(error).toBe('payment_entitlement_key')
  })

  it('sends only an outgoing payment', async () => {
    const [row] = await entitlements(
      (
        await kit.db
          .select({ id: t.fundEvent.id })
          .from(t.fundEvent)
          .where(eq(t.fundEvent.id, seedId('fund_event', 'growth4-call')))
      )[0]?.id as string,
    )
    let error = ''
    try {
      await kit.db
        .update(t.payment)
        .set({ status: 'sent', sentAt: NOW })
        .where(eq(t.payment.id, row?.payment.id as string))
    } catch (e) {
      error = (e as { cause?: { constraint?: string } }).cause?.constraint ?? String(e)
    }
    expect(error).toBe('payment_sent')
  })
})

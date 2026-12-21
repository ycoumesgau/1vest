import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, lte } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { updateNav } from '../funds/service'
import { listPositions } from '../reads/positions'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { lastQuarterEnd } from '../seed/institutional'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { type CalendarInput, type CalendarItem, getCalendarEvent, listCalendar } from './calendar'
import {
  announceEvent,
  cancelEvent,
  confirmEvent,
  sendPayment,
  simulateCallPayment,
} from './service'

/**
 * INV-27, INV-25, PAR-27 (foundations 4.2, 7.5, 14; open point 24): what a holder and a firm
 * read of what is dated for them: the events on what they hold, each as 7.5 says, its amount
 * only once confirmed; the centralisation of a redemption; the next update of the file.
 */
let kit: Kit
const NOW = new Date('2026-12-02T09:00:00Z')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const QP2020 = seedId('fund', 'qorval-patrimoine-2020')
const QP2020_A = shareClassId('qorval-patrimoine-2020', 'A')
const CIP10 = seedId('fund_event', 'cip10-distribution')
const CI2018 = seedId('fund_event', 'ci2018-distribution')
const CI2019 = seedId('fund_event', 'ci2019-distribution')
const QP2020_EVENT = seedId('fund_event', 'qp2020-distribution')
const GROWTH_CALL = seedId('fund_event', 'growth4-call')
const EPD8_CALL = seedId('fund_event', 'epd8-call')
const EPD8_PAID = seedId('fund_event', 'epd8-call-paid')
const LP3_USER = seedId('user', 'lp3-contact')
const LP3_HOLDER = seedId('holder', 'lp3-entity')
const EPD8 = seedId('fund', 'onevest-direct-lending-viii')
const EPD8_I = shareClassId('onevest-direct-lending-viii', 'I')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)
const client = () => kit.rights(PEOPLE.client, 'investor')
const adviser = () => kit.rights(PEOPLE.adviser, 'partner')
const items = async (
  rights: Awaited<ReturnType<typeof client>>,
  input: CalendarInput = {},
): Promise<CalendarItem[]> =>
  value(await listCalendar(kit.db, rights, { limit: 100, ...input })).items
/** A notice: one of the fund's documents, published for its holders. */
const notice = async (fundId: string, title: string) => {
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'generic',
      category: 'notice',
      title,
      fundId,
      visibility: 'fund_holders',
      storageKey: `test/notice-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '1'.repeat(64),
      source: 'test',
      publishedAt: NOW,
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}
const line = (list: CalendarItem[], subjectId: string, holderId = CLIENT_HOLDER) =>
  list.find((i) => i.subjectId === subjectId && i.holder.id === holderId)

describe('what a holder reads', () => {
  it("marks a fund's first distribution (before any of VCE 3 is written), and the next one once the first is cancelled", async () => {
    const w = await middle()
    const announce = async (dueDate: string) =>
      value(
        await announceEvent(kit.db, w, {
          fundId: VCE3,
          shareClassId: VCE3_A,
          kind: 'distribution',
          dueDate,
        }),
      )
    const x = await announce('2026-12-10')
    const y = await announce('2026-12-15')
    const firstOf = async (id: string) => line(await items(await client()), id)?.first
    expect([await firstOf(x.id), await firstOf(y.id)]).toEqual([true, false])
    value(await cancelEvent(kit.db, w, x.id, 'Test'))
    expect([await firstOf(x.id), await firstOf(y.id)]).toEqual([false, true])
    value(await cancelEvent(kit.db, w, y.id, 'Test'))
  })

  it('lists the events on what she holds, each as 7.5 says, and nothing of another fund', async () => {
    const list = await items(await client())
    // CIP 10, confirmed: her 31 units × 50 €, to receive (D1 « À recevoir », 1 550,00 €).
    expect(line(list, CIP10)).toMatchObject({
      kind: 'distribution',
      status: 'to_receive',
      amount: 155_000,
      perUnit: '50.000000',
      example: true,
      fund: { shortName: 'CIP 10' },
    })
    // CI 2018, announced with no amount: « Montant à confirmer ».
    expect(line(list, CI2018)).toMatchObject({ status: 'announced', amount: null, perUnit: null })
    // QP 2020, cancelled: the reason, no amount.
    expect(line(list, QP2020_EVENT)).toMatchObject({
      status: 'cancelled',
      amount: null,
      reason: 'Distribution reportée par la société de gestion.',
    })
    // Its detail: the day it was cancelled, never confirmed (D1 v239 `EcheanceAnnulee`).
    const off = value(await getCalendarEvent(kit.db, await client(), QP2020_EVENT))
    expect(off.cancelledAt !== null && off.confirmedAt === null).toBe(true)
    // Funds she neither holds nor is committed to.
    for (const id of [CI2019, GROWTH_CALL, EPD8_CALL])
      expect(Boolean(line(list, id)), id).toBe(false)
    // Every line is hers, by day.
    expect(list.every((i) => i.holder.id === CLIENT_HOLDER)).toBe(true)
    expect(list.map((i) => i.date)).toEqual([...list.map((i) => i.date)].sort())
  })

  it('follows one event from announced to received, its amount only once confirmed', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-01-20',
        amount: { basis: 'per_unit', perUnit: '1.5' },
      }),
    )
    // Announced with an amount per unit: nothing computed yet.
    expect(line(await items(await client()), e.id)).toMatchObject({
      status: 'announced',
      amount: null,
      perUnit: null,
      example: false,
    })
    // No notice before it is confirmed; then her own copy.
    expect(value(await getCalendarEvent(kit.db, await client(), e.id)).notice).toBeNull()
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '1.5' },
        noticeDocumentId: await notice(VCE3, 'Avis VCE 3'),
      }),
    )
    const confirmed = line(await items(await client()), e.id)
    const [ent] = await kit.db
      .select({ amount: t.eventEntitlement.amount, payment: t.payment.id })
      .from(t.eventEntitlement)
      .innerJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
      .where(
        and(
          eq(t.eventEntitlement.fundEventId, e.id),
          eq(t.eventEntitlement.holderId, CLIENT_HOLDER),
        ),
      )
    expect(confirmed).toMatchObject({
      status: 'to_receive',
      amount: ent?.amount,
      perUnit: '1.500000',
    })
    value(await sendPayment(kit.db, w, ent?.payment as string))
    expect(line(await items(await client()), e.id)?.status).toBe('received')
    // The detail says the same, with how it is computed.
    const detail = value(await getCalendarEvent(kit.db, await client(), e.id))
    expect(detail).toMatchObject({ status: 'received', amount: ent?.amount, perUnit: '1.500000' })
    expect(detail.lines.length > 0 && detail.lines.every((l) => l.unitsScaled !== null)).toBe(true)
    expect(detail.payments.map((p) => p.status)).toEqual(['sent'])
    const [copy] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.title, 'Avis VCE 3'), eq(t.document.holderId, CLIENT_HOLDER)))
    expect(detail.notice).toMatchObject({ documentId: copy?.id, title: 'Avis VCE 3' })
  })

  it('gives a call its tranche and the commitment as it stands (INV-25, institutional)', async () => {
    const lp = await kit.rights(LP3_USER, 'investor')
    const list = await items(lp)
    expect(line(list, EPD8_PAID, LP3_HOLDER)).toMatchObject({
      kind: 'capital_call',
      status: 'paid',
      tranche: 3,
      commitmentShareBp: 1000,
    })
    const coming = line(list, EPD8_CALL, LP3_HOLDER)
    expect(coming).toMatchObject({ status: 'to_pay', tranche: 4, commitmentShareBp: 1000 })
    const detail = value(await getCalendarEvent(kit.db, lp, EPD8_CALL))
    const [c] = await kit.db
      .select()
      .from(t.commitment)
      .where(
        and(
          eq(t.commitment.holderId, LP3_HOLDER),
          eq(t.commitment.fundId, seedId('fund', 'onevest-direct-lending-viii')),
        ),
      )
    // Not yet matched: called before is what the commitment has called; with it, that plus 10 %.
    expect(detail.commitment).toEqual({
      committed: c?.committedAmount,
      calledBefore: c?.calledAmount,
      calledWith: (c?.calledAmount ?? 0) + (coming?.amount ?? 0),
    })
    expect(coming?.amount).toBe(Math.round(((c?.committedAmount ?? 0) * 1000) / 10_000))
    expect(detail.payments).toHaveLength(1)
    expect(detail.payments[0]?.dedicatedIban).toMatch(/^FR/)
    // Beside a fictitious IBAN, a fictitious BIC (D1 v239), never a real bank's.
    expect(detail.payments[0]?.bic).toBe('DEMOFRPPXXX')
    // Paid: called before leaves this call out.
    const paid = value(await getCalendarEvent(kit.db, lp, EPD8_PAID))
    expect(paid.commitment?.calledWith).toBe(c?.calledAmount)
    // Another LP's call is not hers.
    expect(refusal(await getCalendarEvent(kit.db, lp, GROWTH_CALL))).toMatchObject({ status: 404 })
  })

  it('shows the centralisation of a redemption once its day is known, to a firm the ones it prepared', async () => {
    const [request] = await kit.db
      .select()
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.holderId, CLIENT_HOLDER))
    await kit.db
      .update(t.redemptionRequest)
      .set({ cutOffDate: null })
      .where(eq(t.redemptionRequest.id, request?.id as string))
    expect(line(await items(await client()), request?.id as string)).toBeUndefined()
    await kit.db
      .update(t.redemptionRequest)
      .set({ cutOffDate: '2026-12-31' })
      .where(eq(t.redemptionRequest.id, request?.id as string))
    expect(line(await items(await client()), request?.id as string)).toMatchObject({
      kind: 'redemption',
      date: '2026-12-31',
      status: 'redemption_requested',
      amount: null,
      units: { scaled: request?.unitsScaled },
      fund: { id: VCE3 },
    })
    const set = (v: Partial<typeof t.redemptionRequest.$inferInsert>) =>
      kit.db
        .update(t.redemptionRequest)
        .set(v)
        .where(eq(t.redemptionRequest.id, request?.id as string))
    // A firm reads the requests it prepared (#439, as PAR-21 and PAR-25), never one she asked
    // herself on her direct units, nor one another firm prepared.
    await set({ adviserFirmId: null })
    expect(line(await items(await adviser()), request?.id as string)).toBeUndefined()
    await set({ adviserFirmId: seedId('organisation', 'firm-helianthe') })
    expect(line(await items(await adviser()), request?.id as string)).toMatchObject({
      kind: 'redemption',
      date: '2026-12-31',
      status: 'redemption_requested',
      holder: { id: CLIENT_HOLDER },
    })
    expect(
      line(await items(await adviser(), { kind: 'redemption' }), request?.id as string),
    ).toMatchObject({ kind: 'redemption' })
    // Executed, the line says what was paid, to her and to the firm alike.
    const [operation] = await kit.db.select({ id: t.operation.id }).from(t.operation).limit(1)
    const [price] = await kit.db.select({ id: t.nav.id }).from(t.nav).limit(1)
    const [run] = await kit.db
      .insert(t.redemptionRun)
      .values({
        fundId: VCE3,
        centralisationDate: '2030-01-31',
        status: 'centralised',
        centralisedAt: NOW,
        centralisedBy: PEOPLE.middle,
      })
      .returning({ id: t.redemptionRun.id })
    await set({
      status: 'partly_executed',
      runId: run?.id,
      servedScaled: request?.unitsScaled,
      executedAt: NOW,
      operationId: operation?.id,
      navId: price?.id,
      paidAmount: 4_321_00,
    })
    expect(line(await items(await adviser()), request?.id as string)).toMatchObject({
      status: 'redemption_partly_executed',
      amount: 4_321_00,
    })
    expect(line(await items(await client()), request?.id as string)).toMatchObject({
      amount: 4_321_00,
    })
    await set({
      status: request?.status,
      executedAt: request?.executedAt ?? null,
      operationId: request?.operationId ?? null,
      navId: request?.navId ?? null,
      paidAmount: request?.paidAmount ?? null,
      runId: request?.runId ?? null,
      servedScaled: request?.servedScaled ?? null,
    })
    await kit.db.delete(t.redemptionRun).where(eq(t.redemptionRun.id, run?.id as string))
    await set({ adviserFirmId: seedId('organisation', 'firm-lormel') })
    expect(line(await items(await adviser()), request?.id as string)).toBeUndefined()
    // Not yet confirmed by her code, or cancelled: not on her calendar, even with its day set.
    await set({
      status: 'awaiting_confirmation',
      confirmedAt: null,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
    })
    expect(line(await items(await client()), request?.id as string)).toBeUndefined()
    expect(line(await items(await adviser()), request?.id as string)).toBeUndefined()
    await set({ status: 'cancelled', cancelledAt: NOW, cancelledBy: PEOPLE.client })
    expect(line(await items(await client()), request?.id as string)).toBeUndefined()
    expect(line(await items(await adviser()), request?.id as string)).toBeUndefined()
    await set({
      status: request?.status,
      confirmedAt: request?.confirmedAt,
      cancelledAt: null,
      cancelledBy: null,
      adviserFirmId: request?.adviserFirmId ?? null,
    })
    await kit.db
      .update(t.redemptionRequest)
      .set({ cutOffDate: null })
      .where(eq(t.redemptionRequest.id, request?.id as string))
  })

  it('dates the next update of her approved file, by its reason', async () => {
    const list = await items(await client(), { kind: 'file_update' })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'file_update', status: 'to_do', fund: null })
    expect(typeof list[0]?.reason).toBe('string')
    // A file not approved has no update due.
    const [file] = await kit.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, file?.id as string))
    expect(await items(await client(), { kind: 'file_update' })).toEqual([])
    await kit.db
      .update(t.investorFile)
      .set({ status: file?.status as 'approved' })
      .where(eq(t.investorFile.id, file?.id as string))
  })

  it('dates her line on the day her own payment was sent, holder by holder (BO-80)', async () => {
    const w = await middle()
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-02-20',
        amount: { basis: 'per_unit', perUnit: '1' },
      }),
    )
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '1' },
        noticeDocumentId: await notice(VCE3, 'Avis VCE 3, février'),
      }),
    )
    const [ent] = await kit.db
      .select({ payment: t.payment.id })
      .from(t.eventEntitlement)
      .innerJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
      .where(
        and(
          eq(t.eventEntitlement.fundEventId, e.id),
          eq(t.eventEntitlement.holderId, CLIENT_HOLDER),
        ),
      )
    expect(line(await items(await client()), e.id)?.date).toBe('2027-02-20')
    const sent = value(await sendPayment(kit.db, w, ent?.payment as string))
    const day = parisDay(sent.sentAt as Date)
    expect(day < '2027-02-20').toBe(true)
    // Hers is received, on the day it was sent, while the event is not paid whole.
    const [event] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, e.id))
    expect(event?.status).toBe('confirmed')
    expect(line(await items(await client()), e.id)).toMatchObject({ date: day, status: 'received' })
    expect(line(await items(await client(), { to: day }), e.id)?.date).toBe(day)
    expect(line(await items(await client(), { from: '2027-02-20' }), e.id)).toBeUndefined()
  })

  it('dates a distribution paid before its day on the day it was paid, never « Reçu » ahead', async () => {
    const [was] = await kit.db.select().from(t.fundEvent).where(eq(t.fundEvent.id, CIP10))
    if (!was) throw new Error('the seed announces the CIP 10 distribution')
    const paidDay = parisDay(NOW)
    expect(was.dueDate > paidDay).toBe(true)
    // BO-82 « Payer » ahead of its day, as a guided journey does.
    await kit.db
      .update(t.fundEvent)
      .set({ status: 'paid', closedAt: NOW })
      .where(eq(t.fundEvent.id, CIP10))
    try {
      expect(line(await items(await client()), CIP10)?.date).toBe(paidDay)
      // In a window that ends before its due day, as « Prochaines échéances » asks.
      expect(line(await items(await client(), { to: paidDay }), CIP10)?.date).toBe(paidDay)
      expect(line(await items(await client(), { from: was.dueDate }), CIP10)).toBeUndefined()
      // Paid after its day: on its day still, never later.
      await kit.db
        .update(t.fundEvent)
        .set({
          closedAt: new Date(
            `${was.dueDate}T12:00:00Z`.replace(/^(\d{4})/, (y) => String(Number(y) + 1)),
          ),
        })
        .where(eq(t.fundEvent.id, CIP10))
      expect(line(await items(await client()), CIP10)?.date).toBe(was.dueDate)
    } finally {
      await kit.db
        .update(t.fundEvent)
        .set({ status: was.status, closedAt: was.closedAt })
        .where(eq(t.fundEvent.id, CIP10))
    }
  })
})

describe('what a firm reads', () => {
  it('lists its clients, with their referent, narrowed to its own clients or one adviser', async () => {
    const all = await items(await adviser())
    expect(line(all, CIP10)).toMatchObject({ amount: 155_000, adviser: { id: PEOPLE.adviser } })
    expect(new Set(all.map((i) => i.holder.id)).size > 1).toBe(true)
    const mine = await items(await adviser(), { scope: 'mine' })
    expect(mine.length > 0 && mine.every((i) => i.adviser?.id === PEOPLE.adviser)).toBe(true)
    expect(mine.length < all.length).toBe(true)
    const hers = await items(await adviser(), { adviserId: PEOPLE.adviser })
    expect(hers.map((i) => i.key)).toEqual(mine.map((i) => i.key))
  })

  it('says to a firm whether a client is a woman or a man, and whether her file is restricted', async () => {
    const read = async () => line(await items(await adviser()), CIP10)
    const [person] = await kit.db
      .select({ id: t.person.id, civility: t.person.civility })
      .from(t.person)
      .innerJoin(t.holder, eq(t.holder.personId, t.person.id))
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const civility = (c: string | null) =>
      kit.db
        .update(t.person)
        .set({ civility: c })
        .where(eq(t.person.id, person?.id as string))
    // Put back whatever the assertions say, so that a red one leaves the next tests untouched.
    try {
      await civility('Mme')
      expect(await read()).toMatchObject({ holder: { gender: 'female' }, restricted: false })
      await civility('M.')
      expect((await read())?.holder.gender).toBe('male')
    } finally {
      await civility(person?.civility ?? null)
    }
    // The holder herself is told neither.
    expect(line(await items(await client()), CIP10)?.holder.gender).toBeNull()
    const [file] = await kit.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const status = (s: typeof t.investorFile.$inferSelect.status) =>
      kit.db
        .update(t.investorFile)
        .set({ status: s })
        .where(eq(t.investorFile.id, file?.id as string))
    try {
      await status('restricted')
      expect((await read())?.restricted).toBe(true)
      expect(line(await items(await client()), CIP10)?.restricted).toBe(false)
    } finally {
      await status(file?.status as typeof t.investorFile.$inferSelect.status)
    }
  })

  it('never reads a holder of another firm or an LP team, by list, detail or holderId', async () => {
    const firm = await adviser()
    const all = await items(firm)
    const holders = [...new Set(all.map((i) => i.holder.id))]
    const firms = await kit.db
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(inArray(t.holder.id, holders))
    const [own] = await kit.db
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    expect(firms.length > 0 && firms.every((f) => f.firm === own?.firm)).toBe(true)
    expect(holders.includes(LP3_HOLDER)).toBe(false)
    expect(refusal(await listCalendar(kit.db, firm, { holderId: LP3_HOLDER }))).toMatchObject({
      status: 404,
    })
    expect(refusal(await getCalendarEvent(kit.db, firm, EPD8_CALL))).toMatchObject({ status: 404 })
    expect(
      refusal(await getCalendarEvent(kit.db, firm, EPD8_CALL, { holderId: LP3_HOLDER })),
    ).toMatchObject({ status: 404 })
  })

  it('reads only the stake it reads: none of her direct units while she hides them', async () => {
    const w = await middle()
    const ops = await kit.db
      .select({ subscriptionId: t.operation.subscriptionId })
      .from(t.operation)
      .where(and(eq(t.operation.shareClassId, QP2020_A), eq(t.operation.type, 'subscription')))
    const subs = ops.map((o) => o.subscriptionId as string)
    const channel = (to: 'direct' | 'advised') =>
      kit.db.update(t.subscription).set({ channel: to }).where(inArray(t.subscription.id, subs))
    const shown = (to: boolean) =>
      kit.db.update(t.holder).set({ directOrdersShown: to }).where(eq(t.holder.id, CLIENT_HOLDER))
    await channel('direct')
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: QP2020,
        shareClassId: QP2020_A,
        kind: 'distribution',
        dueDate: '2027-03-10',
      }),
    )
    expect(line(await items(await client()), e.id)?.status).toBe('announced')
    expect(line(await items(await adviser()), e.id)).toBeUndefined()
    expect(refusal(await getCalendarEvent(kit.db, await adviser(), e.id))).toMatchObject({
      status: 404,
    })
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '2' },
        noticeDocumentId: await notice(QP2020, 'Avis QP 2020 bis'),
      }),
    )
    expect(line(await items(await adviser()), e.id)).toBeUndefined()
    await shown(true)
    // Shown: the firm reads her line and her copy of the notice.
    expect(value(await getCalendarEvent(kit.db, await adviser(), e.id)).notice?.title).toBe(
      'Avis QP 2020 bis',
    )
    const read = line(await items(await adviser()), e.id)
    expect(read?.amount).toBe(line(await items(await client()), e.id)?.amount)
    expect(read?.amount).toBeGreaterThan(0)
    value(await cancelEvent(kit.db, w, e.id, 'Distribution reportée'))
    // Cancelled after its confirmation: no amount shown any more.
    expect(line(await items(await client()), e.id)).toMatchObject({
      status: 'cancelled',
      amount: null,
      reason: 'Distribution reportée',
    })
    // Nor in its detail: no line, no payment, whoever reads it.
    for (const who of [await client(), await adviser()])
      expect(value(await getCalendarEvent(kit.db, who, e.id))).toMatchObject({
        amount: null,
        perUnit: null,
        lines: [],
        payments: [],
      })
    await shown(false)
    await channel('advised')
  })
})

describe('what a firm reads of a client with advised and direct units', () => {
  it('reads her advised part only while she hides her direct orders, in the detail too', async () => {
    const w = await middle()
    // The seed's client with two orders on VCE 3 A: one of them becomes a direct order.
    const ops = await kit.db
      .select({
        holderId: t.operation.holderId,
        subscriptionId: t.operation.subscriptionId,
        units: t.operation.unitsScaled,
      })
      .from(t.operation)
      .where(and(eq(t.operation.shareClassId, VCE3_A), eq(t.operation.type, 'subscription')))
    const counts = new Map<string, number>()
    for (const o of ops) counts.set(o.holderId, (counts.get(o.holderId) ?? 0) + 1)
    const holderId = [...counts].find(([, n]) => n === 2)?.[0] as string
    const [direct] = ops.filter((o) => o.holderId === holderId).sort((a, b) => a.units - b.units)
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(eq(t.subscription.id, direct?.subscriptionId as string))
    const e = value(
      await announceEvent(kit.db, w, {
        fundId: VCE3,
        shareClassId: VCE3_A,
        kind: 'distribution',
        dueDate: '2027-04-12',
      }),
    )
    value(
      await confirmEvent(kit.db, w, e.id, {
        amount: { basis: 'per_unit', perUnit: '1' },
        noticeDocumentId: await notice(VCE3, 'Avis VCE 3 ter'),
      }),
    )
    const ents = await kit.db
      .select()
      .from(t.eventEntitlement)
      .where(
        and(eq(t.eventEntitlement.fundEventId, e.id), eq(t.eventEntitlement.holderId, holderId)),
      )
    const advised = ents.filter((x) => x.origin === 'advised')
    expect(ents.map((x) => x.origin).sort()).toEqual(['advised', 'direct'])
    const read = value(await getCalendarEvent(kit.db, await adviser(), e.id, { holderId }))
    const sum = advised.reduce((n, x) => n + x.amount, 0)
    expect(read.amount).toBe(sum)
    expect(read.lines.map((l) => [l.origin, l.amount])).toEqual(
      advised.map((x) => ['advised', x.amount]),
    )
    expect(read.payments).toHaveLength(advised.length)
    const [position] = await kit.db
      .select({ units: t.position.unitsScaled })
      .from(t.position)
      .where(and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, VCE3_A)))
    expect(read.holdings.map((h) => h.unitsScaled)).toEqual([
      Number(position?.units) - (direct?.units ?? 0),
    ])
    expect(line(await items(await adviser()), e.id, holderId)?.amount).toBe(sum)
    value(await cancelEvent(kit.db, w, e.id, 'Test'))
    await kit.db
      .update(t.subscription)
      .set({ channel: 'advised' })
      .where(eq(t.subscription.id, direct?.subscriptionId as string))
  })
})

describe('refusals and paging', () => {
  it('refuses the back office, a wrong filter and a holder outside the scope', async () => {
    const office = (await middle()).rights
    expect(refusal(await listCalendar(kit.db, office))).toMatchObject({ status: 404 })
    expect(refusal(await getCalendarEvent(kit.db, office, CIP10))).toMatchObject({ status: 404 })
    const c = await client()
    for (const [input, field] of [
      [{ from: '2026-13-01' }, 'from'],
      [{ to: '2026-02-30' }, 'to'],
      [{ from: '2027-01-02', to: '2027-01-01' }, 'to'],
      [{ kind: 'payment' }, 'kind'],
      [{ fundId: 'nope' }, 'fundId'],
      [{ scope: 'mine' }, 'scope'],
      [{ adviserId: PEOPLE.adviser }, 'adviserId'],
    ] as const)
      expect(refusal(await listCalendar(kit.db, c, input)), field).toMatchObject({
        status: 400,
        fields: { [field]: expect.any(String) },
      })
    expect(refusal(await listCalendar(kit.db, c, { cursor: 'nope' }))).toMatchObject({
      fields: { cursor: 'invalid' },
    })
    expect(refusal(await listCalendar(kit.db, c, { holderId: LP3_HOLDER }))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await getCalendarEvent(kit.db, c, CIP10, { holderId: LP3_HOLDER })),
    ).toMatchObject({ status: 404 })
    expect(refusal(await getCalendarEvent(kit.db, c, 'nope'))).toMatchObject({ status: 404 })
  })

  it('narrows by day, fund and kind, and pages to the same list', async () => {
    const a = await adviser()
    const all = await items(a)
    const walked: string[] = []
    let cursor: string | null = null
    do {
      const page: { items: CalendarItem[]; next: string | null } = value(
        await listCalendar(kit.db, a, { limit: 2, cursor }),
      )
      walked.push(...page.items.map((i) => i.key))
      cursor = page.next
    } while (cursor)
    expect(walked).toEqual(all.map((i) => i.key))
    const cip = all.find((i) => i.subjectId === CIP10) as CalendarItem
    const day = await items(a, { from: cip.date, to: cip.date })
    expect(day.length > 0 && day.every((i) => i.date === cip.date)).toBe(true)
    const fund = await items(a, { fundId: cip.fund?.id as string })
    expect(fund.length > 0 && fund.every((i) => i.fund?.id === cip.fund?.id)).toBe(true)
    const files = await items(a, { kind: 'file_update' })
    expect(files.length > 0 && files.every((i) => i.kind === 'file_update')).toBe(true)
  })
})

describe('ranks, first distributions, the right to read a file and the commitment of a call', () => {
  it('lists the update of a file only to whom may read it', async () => {
    const lp = async () => items(await kit.rights(LP3_USER, 'investor'), { kind: 'file_update' })
    const grants = await kit.db
      .select({ id: t.accessGrant.id, role: t.accessGrant.role })
      .from(t.accessGrant)
      .where(eq(t.accessGrant.userId, LP3_USER))
    const role = (to: 'viewer' | 'preparer') =>
      kit.db
        .update(t.accessGrant)
        .set({ role: to })
        .where(
          inArray(
            t.accessGrant.id,
            grants.map((g) => g.id),
          ),
        )
    await role('preparer')
    expect((await lp()).length > 0).toBe(true)
    await role('viewer')
    expect(await lp()).toEqual([])
    for (const g of grants)
      await kit.db.update(t.accessGrant).set({ role: g.role }).where(eq(t.accessGrant.id, g.id))
  })

  it('counts each commitment of a holder in a fund, and only a confirmed call', async () => {
    const w = await middle()
    const lp = await kit.rights(LP3_USER, 'investor')
    const before = await kit.db
      .select()
      .from(t.commitment)
      .where(and(eq(t.commitment.holderId, LP3_HOLDER), eq(t.commitment.fundId, EPD8)))
    const committed = before.reduce((n, c) => n + c.committedAmount, 0)
    const called = before.reduce((n, c) => n + c.calledAmount, 0)
    // A second commitment of the same holder in the same fund (the ADR: « may commit twice »).
    const [second] = await kit.db
      .insert(t.commitment)
      .values({ holderId: LP3_HOLDER, fundId: EPD8, committedAmount: 40_000_000 })
      .returning()
    // A new entity of LP 3's group, committed and holding nothing yet: its first units are the
    // call's (#596).
    const newcomer = randomUUID()
    const newcomerOrg = randomUUID()
    await kit.db
      .insert(t.organisation)
      .values({ id: newcomerOrg, kind: 'legal_entity', legalName: 'Quercine Épargne' })
    await kit.db.insert(t.holder).values({
      id: newcomer,
      type: 'legal_entity',
      organisationId: newcomerOrg,
      clientGroupId: seedId('organisation', 'lp3-group'),
      channelOfOrigin: 'institutional',
      mifidCategory: 'professional',
    })
    await kit.db
      .insert(t.commitment)
      .values({ holderId: newcomer, fundId: EPD8, committedAmount: 10_000_000 })
    const call = value(
      await announceEvent(kit.db, w, { fundId: EPD8, kind: 'capital_call', dueDate: '2027-06-01' }),
    )
    // Its tranche: fifth of the fund's calls not cancelled (D1 draws four before it).
    expect(line(await items(lp), call.id, LP3_HOLDER)?.tranche).toBe(5)
    value(
      await confirmEvent(kit.db, w, call.id, {
        amount: { basis: 'commitment_share', commitmentShareBp: 1000 },
        noticeDocumentId: await notice(EPD8, 'Avis VDL VIII'),
      }),
    )
    const pays = await kit.db
      .select({ id: t.payment.id, commitmentId: t.eventEntitlement.commitmentId })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
      .where(
        and(
          eq(t.eventEntitlement.fundEventId, call.id),
          eq(t.eventEntitlement.holderId, LP3_HOLDER),
        ),
      )
    expect(pays).toHaveLength(before.length + 1)
    const own = Math.round(((committed + 40_000_000) * 1000) / 10_000)
    const held = async () =>
      (
        await kit.db
          .select({ units: t.position.unitsScaled, cost: t.position.cost })
          .from(t.position)
          .where(and(eq(t.position.holderId, LP3_HOLDER), eq(t.position.shareClassId, EPD8_I)))
      )[0]
    const heldBefore = await held()
    const figures = async () =>
      value(await listPositions(kit.db, lp, LP3_HOLDER)).positions.find(
        (p) => p.shareClass.id === EPD8_I,
      )
    const figuresBefore = await figures()
    // Paid on the day the kit's seed ran, as its NAVs are dated from it: the last NAV is the
    // quarter end at least 60 days before, so the call comes after it on any day (#596).
    const paidAt = new Date()
    const payer = await kit.as(PEOPLE.middle, 'backoffice', paidAt)
    const today = parisDay(paidAt)
    // The NAVs of class I up to the day of payment, the last first: the one in force; the one
    // the seed's tranche 3 bought at (L-77); the one no seeded call bought at (L-2 quarters).
    const navs = await kit.db
      .select()
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, EPD8_I), lte(t.nav.date, today)))
      .orderBy(desc(t.nav.date))
    const [inForce, seeded, unused] = navs
    expect(inForce?.date).toBe(lastQuarterEnd(today))
    // A NAV dated after the day of payment is not in force.
    const [later] = await kit.db
      .insert(t.nav)
      .values({
        shareClassId: EPD8_I,
        date: parisDay(new Date(paidAt.getTime() + 86_400_000)),
        value: '200.000000',
        source: 'simulated',
        createdAt: paidAt,
      })
      .returning()
    // BO-62 may correct the NAV in force while no call used it: the same value is no correction.
    expect(
      value(await updateNav(kit.db, payer, inForce?.id as string, { value: inForce?.value })).id,
    ).toBe(inForce?.id)
    // One transfer matched, the other still expected: the call is counted once, whole.
    value(
      await simulateCallPayment(
        kit.db,
        payer,
        pays.find((p) => p.commitmentId !== second?.id)?.id as string,
      ),
    )
    await kit.db.delete(t.nav).where(eq(t.nav.id, later?.id as string))
    // The transfer matched issues the units its amount buys at the NAV in force, rounded down as
    // an order's (foundations 4.4, 6.1); the position grows by them and by the amount.
    const [issued] = await kit.db
      .select({
        units: t.operation.unitsScaled,
        nav: t.operation.navValue,
        amount: t.operation.amount,
      })
      .from(t.operation)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.operationId, t.operation.id))
      .where(
        and(
          eq(t.eventEntitlement.fundEventId, call.id),
          eq(t.eventEntitlement.holderId, LP3_HOLDER),
        ),
      )
    expect(issued?.nav).toBe(inForce?.value)
    // Class I keeps three decimals: units × 1 000 = amount (cents) × 10^7 ÷ the NAV in micro-euros.
    expect(issued?.units).toBe(
      Number(
        (BigInt(issued?.amount ?? 0) * 10_000_000n) /
          BigInt(Math.round(Number(inForce?.value) * 1_000_000)),
      ),
    )
    expect((issued?.units ?? 0) > 0).toBe(true)
    expect(await held()).toEqual({
      units: (heldBefore?.units ?? 0) + (issued?.units ?? 0),
      cost: (heldBefore?.cost ?? 0) + (issued?.amount ?? 0),
    })
    // The newcomer's transfer matched: its position is born with the call's units and amount.
    const [first] = await kit.db
      .select({ id: t.payment.id })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
      .where(
        and(eq(t.eventEntitlement.fundEventId, call.id), eq(t.eventEntitlement.holderId, newcomer)),
      )
    value(await simulateCallPayment(kit.db, payer, first?.id as string))
    const [born] = await kit.db
      .select({ units: t.position.unitsScaled, cost: t.position.cost })
      .from(t.position)
      .where(and(eq(t.position.holderId, newcomer), eq(t.position.shareClassId, EPD8_I)))
    // 10 % of 100 000,00 €: 10 000,00 € at the NAV in force.
    expect(born).toEqual({
      units: Number(
        (1_000_000n * 10_000_000n) / BigInt(Math.round(Number(inForce?.value) * 1_000_000)),
      ),
      cost: 1_000_000,
    })
    // Paid after the last NAV, the call counts at once (foundations 4.4): paid in, and its units,
    // now held, valued at the last NAV, within a cent a unit of what it paid.
    const figuresAfter = await figures()
    expect(figuresAfter?.unitsScaled).toBe(await held().then((h) => h?.units))
    const paid = (figuresAfter?.paidIn ?? 0) - (figuresBefore?.paidIn ?? 0)
    const valued = (figuresAfter?.value ?? 0) - (figuresBefore?.value ?? 0)
    expect(paid > 0).toBe(true)
    expect(Math.abs(valued - paid) < 100).toBe(true)
    expect((figuresBefore?.value ?? 0) > 0).toBe(true)
    // Now a call used it, BO-62 keeps it (« nav_used »), as the NAV the seed's tranche 3 bought
    // at; a NAV no call bought at stays open to a correction.
    for (const used of [inForce, seeded]) {
      expect(
        refusal(await updateNav(kit.db, payer, used?.id as string, { value: '107.000000' })),
      ).toMatchObject({ status: 409, current: 'nav_used' })
    }
    expect(
      value(await updateNav(kit.db, payer, unused?.id as string, { value: unused?.value })).id,
    ).toBe(unused?.id)
    const detail = value(await getCalendarEvent(kit.db, lp, call.id, { holderId: LP3_HOLDER }))
    expect(detail.payments).toHaveLength(before.length + 1)
    expect(detail.commitment).toEqual({
      committed: committed + 40_000_000,
      calledBefore: called,
      calledWith: called + own,
    })
    // The seed's call to pay, cancelled: no amount in its commitment, and the new call ranks fourth.
    value(await cancelEvent(kit.db, w, EPD8_CALL, 'Test'))
    const cancelled = value(await getCalendarEvent(kit.db, lp, EPD8_CALL, { holderId: LP3_HOLDER }))
    expect(cancelled.commitment?.calledWith).toBe(cancelled.commitment?.calledBefore)
    expect(cancelled).toMatchObject({ amount: null, lines: [], payments: [] })
    // Cancelled after its amount was confirmed: both days, so the notice's sentence is true.
    expect(cancelled.cancelledAt !== null && cancelled.confirmedAt !== null).toBe(true)
    expect(line(await items(lp), call.id, LP3_HOLDER)?.tranche).toBe(4)
  })
})

describe('an entity of an LP team with no date yet (D1 `CalendrierInstit`)', () => {
  it('names its commitment still to sign, on the unfiltered calendar of the team only', async () => {
    const admin = await kit.rights(seedId('user', 'lp2-admin'), 'investor')
    // A new entity of the team's group: no position, no date.
    const org = randomUUID()
    const retraite = randomUUID()
    await kit.db
      .insert(t.organisation)
      .values({ id: org, kind: 'legal_entity', legalName: 'Quercine Prévoyance' })
    await kit.db.insert(t.holder).values({
      id: retraite,
      type: 'legal_entity',
      organisationId: org,
      clientGroupId: seedId('organisation', 'lp2-group'),
      channelOfOrigin: 'institutional',
      mifidCategory: 'professional',
    })
    const list = async (input: CalendarInput = {}) =>
      value(await listCalendar(kit.db, admin, { limit: 100, ...input }))
    expect((await list()).items.some((i) => i.holder.id === retraite)).toBe(false)
    expect((await list()).pending).toEqual([])
    const [sub] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'SOUS-TEST-PENDING',
        holderId: retraite,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        channel: 'institutional',
        status: 'kyb_in_progress',
        ownerRole: 'lp_signatory',
        amount: 100_000_000,
        initiatorUserId: PEOPLE.sales,
      })
      .returning({ id: t.subscription.id })
    const { pending } = await list()
    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({
      holder: { id: retraite, name: 'Quercine Prévoyance' },
      fund: { id: seedId('fund', 'onevest-scale-up-fund-iv'), name: '1vest Scale-up Fund IV' },
    })
    // A filter would make « no date yet » false: nothing then.
    expect((await list({ kind: 'capital_call' })).pending).toEqual([])
    // Signed, it is no longer « à signer ».
    await kit.db
      .update(t.subscription)
      .set({ status: 'signed' })
      .where(eq(t.subscription.id, sub?.id as string))
    expect((await list()).pending).toEqual([])
    // Another team, or a holder outside the team, never reads it.
    const lp3 = await kit.rights(LP3_USER, 'investor')
    expect(value(await listCalendar(kit.db, lp3, { limit: 100 })).pending).toEqual([])
  })
})

import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getRedemptionRequest } from '../redemptions/reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { listPositions } from './positions'
import { listRedemptionRequests } from './redemptions'

/**
 * Foundations 4.4, « Distributed: distributions and redemptions received » (D1 v272, D2 v180,
 * #739): an executed redemption counts in « Distribué », the DPI, the gain and the multiple once
 * its payment left, not before; its units are gone at once. A holder's requests say what INV-21
 * and PAR-25 write of each: who prepared it, the estimate, what was served, paid and when.
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** The seed's request of D1 (RACH-2026-00007), on her VCE 3 position. */
async function seedRequest() {
  const [r] = await kit.db
    .select()
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.reference, 'RACH-2026-00007'))
  if (!r) throw new Error('the seed holds RACH-2026-00007')
  return r
}

describe('a redemption received', () => {
  it('counts once its payment left; an executed one not yet paid moves units, not money', async () => {
    const r = await seedRequest()
    const read = async () => {
      const book = value(
        await listPositions(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER),
      )
      const p = book.positions.find((x) => x.shareClass.id === r.shareClassId)
      if (!p?.figuresAt) throw new Error('her position is valued')
      return { p, totals: book.totals }
    }
    const before = await read()
    const at = before.p.figuresAt as string
    // Executed on the class's last unit value: 1,000 units for 1 500,00 €.
    const [operation] = await kit.db
      .insert(t.operation)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: r.shareClassId,
        type: 'redemption',
        unitsScaled: 1_000,
        amount: 150_000,
        valueDate: at,
      })
      .returning({ id: t.operation.id })
    const [payment] = await kit.db
      .insert(t.payment)
      .values({
        operationId: operation?.id,
        direction: 'outgoing',
        expectedAmount: 150_000,
        method: 'transfer',
        reference: 'DEMO-RACHAT-TEST-RECEIVED',
        status: 'expected',
      })
      .returning({ id: t.payment.id })
    const unpaid = await read()
    expect(unpaid.p.redeemed).toBe(before.p.redeemed)
    expect(unpaid.totals.redeemed).toBe(before.totals.redeemed)
    expect(unpaid.p.dpi).toBe(before.p.dpi)
    expect(unpaid.p.yearlyReturnBp).toBe(before.p.yearlyReturnBp)
    expect(unpaid.p.operations.find((o) => o.id === operation?.id)?.unpaid).toBe(true)
    // BO-80 sent it: received, in « Distribué » and the gain.
    await kit.db
      .update(t.payment)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(t.payment.id, payment?.id as string))
    const paid = await read()
    expect(paid.p.redeemed).toBe(before.p.redeemed + 150_000)
    expect(paid.totals.redeemed).toBe(before.totals.redeemed + 150_000)
    expect(paid.p.gain).toBe(unpaid.p.gain + 150_000)
    expect(paid.p.yearlyReturnBp === unpaid.p.yearlyReturnBp).toBe(false)
    expect(paid.p.operations.find((o) => o.id === operation?.id)?.unpaid).toBe(false)
    // A ledger line with no payment (an import, before redemption runs) was paid.
    await kit.db.delete(t.payment).where(eq(t.payment.id, payment?.id as string))
    expect((await read()).p.redeemed).toBe(before.p.redeemed + 150_000)
    await kit.db.delete(t.operation).where(eq(t.operation.id, operation?.id as string))
  })
})

describe('a holder’s redemption requests, as INV-21 and PAR-25 write them', () => {
  it('who prepared it, then what was served and paid, the day it is due and the day it left', async () => {
    const r = await seedRequest()
    const list = async () =>
      value(
        await listRedemptionRequests(
          kit.db,
          await kit.rights(PEOPLE.client, 'investor'),
          CLIENT_HOLDER,
        ),
      ).items.find((x) => x.id === r.id)
    expect(await list()).toMatchObject({
      status: 'requested',
      preparedBy: { userId: PEOPLE.adviser, name: expect.any(String) },
      estimatedScaled: null,
      operationId: null,
      servedScaled: null,
      paidAmount: null,
      paymentBy: null,
      paidAt: null,
    })
    expect((await list())?.preparedBy?.name).not.toBe('')
    // Executed at a unit value of 31/12/2026: due a month later, then paid.
    const [nav] = await kit.db
      .insert(t.nav)
      .values({
        shareClassId: r.shareClassId,
        date: '2031-12-31',
        value: '160.120000',
        source: 'test',
      })
      .returning({ id: t.nav.id })
    const [operation] = await kit.db
      .insert(t.operation)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: r.shareClassId,
        type: 'redemption',
        unitsScaled: 50_000,
        amount: 800_600,
        valueDate: '2031-12-31',
      })
      .returning({ id: t.operation.id })
    const [cls] = await kit.db
      .select({ fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, r.shareClassId))
    const done = new Date('2032-01-02T10:00:00Z')
    const [run] = await kit.db
      .insert(t.redemptionRun)
      .values({
        fundId: cls?.fundId as string,
        centralisationDate: '2031-12-30',
        status: 'executed',
        centralisedAt: done,
        centralisedBy: PEOPLE.middle,
        navDate: '2031-12-31',
        executedAt: done,
        executedBy: PEOPLE.middle,
      })
      .returning({ id: t.redemptionRun.id })
    await kit.db
      .update(t.redemptionRequest)
      .set({
        runId: run?.id,
        status: 'executed',
        navId: nav?.id,
        operationId: operation?.id,
        servedScaled: 50_000,
        paidAmount: 800_600,
        executedAt: new Date('2032-01-02T10:00:00Z'),
      })
      .where(eq(t.redemptionRequest.id, r.id))
    await kit.db.insert(t.payment).values({
      operationId: operation?.id,
      direction: 'outgoing',
      expectedAmount: 800_600,
      method: 'transfer',
      reference: 'DEMO-RACHAT-TEST-LIST',
      status: 'expected',
    })
    expect(await list()).toMatchObject({
      status: 'executed',
      operationId: operation?.id,
      servedScaled: 50_000,
      paidAmount: 800_600,
      paymentBy: '2032-01-31',
      paidAt: null,
    })
    const sent = new Date('2032-01-22T09:00:00Z')
    await kit.db
      .update(t.payment)
      .set({ status: 'sent', sentAt: sent })
      .where(eq(t.payment.operationId, operation?.id as string))
    expect((await list())?.paidAt).toEqual(sent)
  })

  it('a request by amount: its units estimated at the last unit value until its execution', async () => {
    const r = await seedRequest()
    await kit.db.insert(t.redemptionRequest).values({
      holderId: CLIENT_HOLDER,
      shareClassId: r.shareClassId,
      kind: 'amount',
      amount: 800_000,
      status: 'requested',
      reference: 'RACH-2026-93000',
      requestedBy: PEOPLE.client,
      requestedAt: new Date('2026-11-29T10:00:00Z'),
      confirmedAt: new Date('2026-11-29T10:00:00Z'),
    })
    const [line] = value(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(PEOPLE.client, 'investor'),
        CLIENT_HOLDER,
      ),
    ).items.filter((x) => x.reference === 'RACH-2026-93000')
    expect(line?.preparedBy).toBe(null)
    // Her units of this class are held through her adviser's firm: a request of her own may
    // take none, so the estimate is capped at zero, as INV-26 caps it.
    expect(line?.estimatedScaled).toBe(0)
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: PEOPLE.client })
      .where(
        and(
          eq(t.redemptionRequest.holderId, CLIENT_HOLDER),
          eq(t.redemptionRequest.reference, 'RACH-2026-93000'),
        ),
      )
    const [ended] = value(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(PEOPLE.client, 'investor'),
        CLIENT_HOLDER,
      ),
    ).items.filter((x) => x.reference === 'RACH-2026-93000')
    expect(ended?.estimatedScaled).toBe(null)
  })

  it('an estimate never above the units the request may take, as INV-26 caps it', async () => {
    const r = await seedRequest()
    const [big] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: r.shareClassId,
        kind: 'amount',
        // 100 000 000,00 €: far beyond her position.
        amount: 10_000_000_000,
        status: 'requested',
        reference: 'RACH-2026-93001',
        // Prepared by her adviser's firm, on the units it holds for her.
        adviserFirmId: r.adviserFirmId,
        requestedBy: PEOPLE.adviser,
        requestedAt: new Date('2026-11-30T10:00:00Z'),
        confirmedAt: new Date('2026-11-30T10:00:00Z'),
      })
      .returning({ id: t.redemptionRequest.id })
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const [line] = value(await listRedemptionRequests(kit.db, rights, CLIENT_HOLDER)).items.filter(
      (x) => x.id === big?.id,
    )
    const detail = value(await getRedemptionRequest(kit.db, rights, big?.id as string))
    expect((detail.estimate?.unitsScaled ?? 0) > 0).toBe(true)
    expect(line?.estimatedScaled).toBe(detail.estimate?.unitsScaled)
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: PEOPLE.client })
      .where(eq(t.redemptionRequest.id, big?.id as string))
  })
})

import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { matchManually, refundSurplus, simulateIncoming } from '../payments/service'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { listPaymentsToSend } from './reads'
import { payDistribution } from './service'

/**
 * BO-80, as agreed with `core` on #508: a distribution's payment names its class (« part A »),
 * a statement's none; a surplus refunded to its payer is listed among the payments sent, with
 * its order and who refunded it, and never as « À envoyer ».
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const list = async (input: Parameters<typeof listPaymentsToSend>[2]) =>
  value(await listPaymentsToSend(kit.db, (await kit.middle()).rights, { limit: 100, ...input }))

describe('the class of a payment', () => {
  it("is the entitlement's for a distribution, and none for a statement", async () => {
    const distributions = (await list({ object: 'distribution' })).items
    expect(distributions.length > 0).toBe(true)
    const entitlements = await kit.db
      .select({ payment: t.payment.id, classId: t.eventEntitlement.shareClassId })
      .from(t.payment)
      .innerJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
    const classes = await kit.db
      .select({ id: t.shareClass.id, code: t.shareClass.code })
      .from(t.shareClass)
    for (const p of distributions) {
      const classId = entitlements.find((e) => e.payment === p.id)?.classId ?? null
      expect(p.shareClass).toEqual(classId ? classes.find((c) => c.id === classId) : null)
    }
    expect(distributions.some((p) => p.shareClass !== null)).toBe(true)
    const statements = (await list({ status: 'sent', object: 'retro_statement' })).items
    expect(statements.length > 0).toBe(true)
    expect(statements.every((p) => p.shareClass === null && p.subscription === null)).toBe(true)
  })
})

describe('a surplus refunded', () => {
  it('is listed as sent, with its holder, its order and who refunded it; never as to send', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const order = value(await kit.check(await kit.middle(), signed.id))
    const over = value(
      await simulateIncoming(kit.db, await kit.middle(), order.id, 'exact', 3_000_000),
    )
    value(await matchManually(kit.db, await kit.middle(), over.id, 'Virement conservé'))
    const refund = value(await refundSurplus(kit.db, await kit.middle(), order.id, 'Trop-perçu'))
    expect(refund.status).toBe('refunded')

    const sent = await list({ status: 'sent', object: 'refund' })
    const row = sent.items.find((p) => p.id === refund.id)
    expect(row).toMatchObject({
      object: 'refund',
      status: 'sent',
      reference: refund.reference,
      amount: 500_000,
      holder: { id: CLIENT_HOLDER, name: expect.stringMatching(/\S/) },
      subscription: { id: order.id, reference: order.reference },
      sentBy: { id: PEOPLE.middle, name: expect.stringMatching(/\S/) },
      event: null,
      // Its order's fund and class (D3 v153 BO-80: « Souscription SOUS-…, 1vest Capital
      // Europe 3, part A »).
      fund: { name: '1vest Capital Europe 3' },
      shareClass: { id: VCE3_A, code: 'A' },
      firm: null,
      statement: null,
    })
    expect(row?.sentAt?.toISOString()).toBe(refund.matchedAt?.toISOString())
    expect(sent.items.every((p) => p.object === 'refund')).toBe(true)
    // The payment keeps its own status.
    const [stored] = await kit.db.select().from(t.payment).where(eq(t.payment.id, refund.id))
    expect(stored?.status).toBe('refunded')

    // A distribution paid after it, every payment in one step and at one time: every payment
    // sent, latest first, the refund after them by the time it was refunded; paged one at a
    // time, each payment once, through the ties of one time.
    const toSend = (await list({ status: 'expected', object: 'distribution' })).items
    const eventId = toSend[0]?.event?.id as string
    const paid = toSend.filter((p) => p.event?.id === eventId).map((p) => p.id)
    expect(paid.length >= 2).toBe(true)
    const later = new Date((refund.matchedAt as Date).getTime() + 60_000)
    value(await payDistribution(kit.db, await kit.as(PEOPLE.middle, 'backoffice', later), eventId))
    const all = await list({ status: 'sent' })
    expect(
      all.items
        .slice(0, paid.length)
        .map((p) => p.id)
        .sort(),
    ).toEqual([...paid].sort())
    expect(all.items[paid.length]?.id).toBe(refund.id)
    const times = all.items.map((p) => p.sentAt?.getTime() ?? 0)
    expect(times).toEqual([...times].sort((a, b) => b - a))
    const ids: string[] = []
    let cursor: string | null | undefined
    do {
      const one = value(
        await listPaymentsToSend(kit.db, (await kit.middle()).rights, {
          status: 'sent',
          limit: 1,
          cursor,
        }),
      )
      ids.push(...one.items.map((p) => p.id))
      cursor = one.next
    } while (cursor)
    expect(ids).toEqual(all.items.map((p) => p.id))

    // Never « À envoyer ».
    expect((await list({ status: 'expected' })).items.some((p) => p.id === refund.id)).toBe(false)
    expect((await list({ status: 'expected', object: 'refund' })).items).toEqual([])
  })
})

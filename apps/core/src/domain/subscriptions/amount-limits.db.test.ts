import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import { amountLimits } from './amount-limits'
import { createDraft, fill } from './service'

/**
 * #897 point 3: what the amount step says before the entry is what `fill` refuses after it. The
 * least the order may be is taken and a cent under it refused; the most is taken and a cent over
 * it refused, on the cumulated basis with what the holder already subscribed.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const setA = (values: Partial<typeof t.shareClass.$inferInsert>) =>
  kit.db.update(t.shareClass).set(values).where(eq(t.shareClass.id, VCE3_A))
const RESET: Partial<typeof t.shareClass.$inferInsert> = {
  maximumAmount: null,
  noDistributionFee: false,
  minimumBasis: 'initial',
  minimumAmount: 2_000_000,
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const draft = async (amount: number) =>
  value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount,
    }),
  )
const limitsOf = async (id: string) => {
  const limits = value(await amountLimits(kit.db, (await kit.adviser()).rights, id))
  if (!limits) throw new Error('the order has its class')
  return limits
}

describe('the amount limits said before the entry (#897)', () => {
  it('give the least and the most that `fill` takes, and refuse a cent beyond either', async () => {
    await setA({ minimumBasis: 'cumulated', minimumAmount: 100_000_000 })
    const order = await draft(100_000_000)
    try {
      const below = await limitsOf(order.id)
      const least = below.least as number
      expect(least > 0).toBe(true)
      expect(
        refusal(await fill(kit.db, await kit.adviser(), order.id, { amount: least - 1 })),
      ).toMatchObject({ status: 400, fields: { amount: 'below_minimum' } })
      expect((await fill(kit.db, await kit.adviser(), order.id, { amount: least })).ok).toBe(true)

      await setA({ minimumBasis: 'cumulated', minimumAmount: 1, maximumAmount: least + 300_000 })
      const above = await limitsOf(order.id)
      const most = above.most as number
      expect(most > 0).toBe(true)
      expect(
        refusal(await fill(kit.db, await kit.adviser(), order.id, { amount: most + 1 })),
      ).toMatchObject({ status: 400, fields: { amount: 'above_maximum' } })
      expect((await fill(kit.db, await kit.adviser(), order.id, { amount: most })).ok).toBe(true)
    } finally {
      await setA(RESET)
      await kit.db
        .update(t.subscription)
        .set({ status: 'cancelled' })
        .where(eq(t.subscription.id, order.id))
    }
  })

  it('say a class that takes no distribution fee', async () => {
    const order = await draft(2_000_000)
    try {
      expect((await limitsOf(order.id)).noDistributionFee).toBe(false)
      await setA({ noDistributionFee: true })
      expect((await limitsOf(order.id)).noDistributionFee).toBe(true)
    } finally {
      await setA(RESET)
      await kit.db
        .update(t.subscription)
        .set({ status: 'cancelled' })
        .where(eq(t.subscription.id, order.id))
    }
  })
})

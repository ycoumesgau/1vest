import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { MONTCLAR } from '../demo/montclar'
import { listPositions } from '../reads/positions'
import { seedId } from '../seed/ids'
import { type Kit, openKit, value } from '../test-kit'
import { getGroup } from './group'

/**
 * INV-70 « Vue du groupe »: « Distribué » holds the redemptions received (foundations 4.4), an
 * executed one counting once its payment left (D1 v272, D2 v180, #739), as `listPositions` does.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const HUGUES = seedId('user', 'montclar-hugues')

describe('a group’s « Distribué »', () => {
  it('counts a redemption once its payment left, in the amount, the count and the rate', async () => {
    const rights = await kit.rights(HUGUES, 'investor')
    const [p] = value(await listPositions(kit.db, rights, SC)).positions
    if (!p?.figuresAt) throw new Error('the SC holds a valued position')
    const line = async () => value(await getGroup(kit.db, rights, MONTCLAR.group)).lines[0]
    const before = await line()
    const [operation] = await kit.db
      .insert(t.operation)
      .values({
        holderId: SC,
        shareClassId: p.shareClass.id,
        type: 'redemption',
        unitsScaled: 1,
        amount: 1_000_000,
        valueDate: p.figuresAt,
      })
      .returning({ id: t.operation.id })
    const [payment] = await kit.db
      .insert(t.payment)
      .values({
        operationId: operation?.id,
        direction: 'outgoing',
        expectedAmount: 1_000_000,
        method: 'transfer',
        reference: 'DEMO-RACHAT-TEST-GROUP',
        status: 'expected',
      })
      .returning({ id: t.payment.id })
    const unpaid = await line()
    expect(unpaid?.distributed).toBe(before?.distributed)
    expect(unpaid?.distributions).toBe(before?.distributions)
    expect(unpaid?.yearlyReturnBp).toBe(before?.yearlyReturnBp)
    await kit.db
      .update(t.payment)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(t.payment.id, payment?.id as string))
    const paid = await line()
    expect(paid?.distributed).toBe((before?.distributed ?? 0) + 1_000_000)
    expect(paid?.distributions).toBe((before?.distributions ?? 0) + 1)
    expect(paid?.yearlyReturnBp === before?.yearlyReturnBp).toBe(false)
    await kit.db.delete(t.payment).where(eq(t.payment.id, payment?.id as string))
    await kit.db.delete(t.operation).where(eq(t.operation.id, operation?.id as string))
  })
})

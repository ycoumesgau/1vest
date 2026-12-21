import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { listPayments } from '.'
import { listPaymentsOf, PAYMENTS_OF_MAX } from './payments-of'

/**
 * BO-80's list reads the payments of every order it shows in one call (#1126): each as
 * `subscriptions/[id]/payments` reads it, and never a subscription the session may not read.
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('the payments of several subscriptions', () => {
  it('reads each as its own route does, and leaves out what the session may not read', async () => {
    const paid = [
      ...new Set(
        (await kit.db.select({ id: t.payment.subscriptionId }).from(t.payment))
          .map((p) => p.id)
          .filter((id): id is string => id !== null),
      ),
    ]
    expect(paid.length > 1).toBe(true)
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const all = value(await listPaymentsOf(kit.db, middle, paid)).items
    for (const id of paid) {
      const one = await listPayments(kit.db, middle, id)
      expect(id in all).toBe(one.ok)
      if (one.ok) expect(all[id]).toEqual(one.value)
    }
    expect(Object.keys(all).length > 1).toBe(true)

    // An investor reads her own orders' payments only: another's is left out, not emptied.
    const client = await kit.rights(PEOPLE.client, 'investor')
    const hers = value(await listPaymentsOf(kit.db, client, paid)).items
    for (const id of paid) {
      const own = await listPayments(kit.db, client, id)
      expect(id in hers).toBe(own.ok)
    }
    expect(Object.keys(hers).length < paid.length).toBe(true)
  })

  it(`refuses more than ${PAYMENTS_OF_MAX} subscriptions at once`, async () => {
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const many = Array.from({ length: PAYMENTS_OF_MAX + 1 }, () => crypto.randomUUID())
    expect((await listPaymentsOf(kit.db, middle, many)).ok).toBe(false)
  })
})

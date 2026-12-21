import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { PAYMENTS_OF_MAX } from '../domain/reads/payments-of'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the route: `GET /v1/{audience}/payments?subscriptions=<id>,<id>` (BO-80's list,
 * #1126). Ids that are not UUIDs, or more than the cap, are refused; each subscription is read
 * as `subscriptions/[id]/payments` reads it, and one the session may not read is left out.
 */
let kit: RouteKit
let client: string
let middle: string
let paid: string[]

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  middle = await kit.signIn('bo-middle', 'backoffice')
  paid = [
    ...new Set(
      (await kit.db.select({ id: t.payment.subscriptionId }).from(t.payment))
        .map((p) => p.id)
        .filter((id): id is string => id !== null),
    ),
  ]
}, 120_000)

afterAll(async () => kit?.close())

const many = (audience: string, token: string, ids: string[]) =>
  kit.call(
    'GET',
    '[audience]/payments',
    { audience },
    { token, query: { subscriptions: ids.join(',') } },
  )
const one = (audience: string, token: string, id: string) =>
  kit.call('GET', '[audience]/subscriptions/[id]/payments', { audience, id }, { token })

describe('GET payments of several subscriptions', () => {
  it('refuses an id that is no UUID, and more than the cap; takes the cap itself', async () => {
    expect((await many('backoffice', middle, ['not-a-uuid'])).status).toBe(400)
    const ids = (n: number) => Array.from({ length: n }, () => crypto.randomUUID())
    expect((await many('backoffice', middle, ids(PAYMENTS_OF_MAX + 1))).status).toBe(400)
    const full = await many('backoffice', middle, ids(PAYMENTS_OF_MAX))
    expect(full.status).toBe(200)
    expect(full.body).toEqual({ items: {} })
  })

  it('answers each as its own route does, for staff and for an investor’s own orders only', async () => {
    for (const [audience, token] of [
      ['backoffice', middle],
      ['investor', client],
    ] as const) {
      const answer = await many(audience, token, paid)
      expect(answer.status).toBe(200)
      const items = answer.body.items as Record<string, unknown>
      for (const id of paid) {
        const single = await one(audience, token, id)
        expect(id in items).toBe(single.status === 200)
        if (single.status === 200) expect(items[id]).toEqual(single.body)
      }
    }
    const hers = (await many('investor', client, paid)).body.items as Record<string, unknown>
    expect(Object.keys(hers).length < paid.length).toBe(true)
  })
})

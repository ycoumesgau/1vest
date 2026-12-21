import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../db/schema'
import { wrongStatus } from '../outcome'
import { SEED_ORDERS } from '../seed/people'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { restoreCheckpoint } from './checkpoints'
import { MONTCLAR } from './montclar'

/**
 * A refusal on the way of a checkpoint rolls the whole restore back, the reset included: the demo
 * stays as it was. Compliance's review is made to refuse once, late in BO-42's preparation.
 */
const fail = vi.hoisted(() => ({ review: false }))
vi.mock('../files/service', async (original) => {
  const actual = await original<typeof import('../files/service')>()
  return {
    ...actual,
    startReview: (async (...args: Parameters<typeof actual.startReview>) =>
      fail.review
        ? wrongStatus('in_review')
        : actual.startReview(...args)) as typeof actual.startReview,
  }
})

let kit: Kit
/** A checkpoint asks no code (owner, 15 December 2026). */
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
}
const admin = () => kit.as(PEOPLE.admin, 'backoffice')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('a checkpoint refused on the way', () => {
  it('leaves the demo as it was, the reset included', async () => {
    const earlier = value(
      await restoreCheckpoint(
        kit.db,
        await admin(),
        'retail_to_check',
        { confirm: 'retail_to_check' },
        env,
        kit.storage,
      ),
    )
    fail.review = true
    expect(
      refusal(
        await restoreCheckpoint(
          kit.db,
          await admin(),
          'institutional_in_progress',
          { confirm: 'institutional_in_progress' },
          env,
          kit.storage,
        ),
      ),
    ).toMatchObject({ status: 409 })
    fail.review = false
    const subs = (await kit.db.select({ id: t.subscription.id }).from(t.subscription)).filter(
      (s) => !SEED_ORDERS.includes(s.id),
    )
    const keys = (await kit.db.select().from(t.demoCheckpoint)).map((r) => r.key)
    // The seed holds the group, its SC and the SAS (#573); nothing of the checkpoint beside them.
    const seeded = [MONTCLAR.group, MONTCLAR.sc, MONTCLAR.entity]
    const montclar = (await kit.db.select().from(t.organisation)).filter(
      (o) => o.legalName.includes('Montclar') && !seeded.includes(o.id),
    )
    expect([subs.map((s) => s.id), keys, montclar]).toEqual([
      [earlier.subscriptionId],
      ['retail_to_check'],
      [],
    ])
  })
})

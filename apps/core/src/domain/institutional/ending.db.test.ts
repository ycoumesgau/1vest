import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { adminsOf } from './ended'
import { endingAccess } from './ending'

/**
 * D1 suite v52 `EquipeEtats` 9 b: the outside adviser of one order of SC Montclar Patrimoine
 * reads, 30 days before its last day, that the access ends, the order's fund and entity, and who
 * manages the team.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const GROUP = seedId('organisation', 'montclar-group')
const ADVISER = '00000000-0000-4000-8000-0000000072b9'
// The access holds through 31/12/2026: stored as the start of the next day (`endOfDay`).
const END = new Date('2027-01-01T00:00:00Z')
let grantId = ''

describe('9 b « Votre accès prend fin le … »', () => {
  it('waits until 30 days before the last day, then names the order and whom to ask', async () => {
    const order = value(
      await createInstitutional(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        amount: 500_000_000,
      }),
    )
    await kit.db.update(t.subscription).set({ holderId: SC }).where(eq(t.subscription.id, order.id))
    await kit.db.insert(t.appUser).values({
      id: ADVISER,
      email: 'demo.mailbox+conseil-externe-fin@example.test',
      displayName: 'Conseil externe',
      audience: 'investor',
      locale: 'fr',
    })
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: ADVISER,
        scope: 'subscription',
        subscriptionId: order.id,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
        endsAt: END,
      })
      .returning()
    grantId = grant?.id as string
    const rights = await kit.rights(ADVISER, 'investor')
    // 31 days before its last day (Paris): nothing yet.
    expect(
      refusal(await endingAccess(kit.db, rights, new Date('2026-11-30T12:00:00Z'))),
    ).toMatchObject({ status: 404 })
    // 30 days before: the reminder.
    const ending = value(await endingAccess(kit.db, rights, new Date('2026-12-01T12:00:00Z')))
    expect(ending).toEqual({
      endsAt: '2026-12-31',
      fund: expect.stringContaining('Scale-up'),
      entity: 'SC Montclar Patrimoine',
      admins: await adminsOf(kit.db, GROUP, new Date('2026-12-01T12:00:00Z')),
    })
    expect(ending.admins).toContain('Hugues Montclar')
    // Its last day still: the reminder; the next day, the access has ended.
    expect(value(await endingAccess(kit.db, rights, new Date('2026-12-31T20:00:00Z'))).endsAt).toBe(
      '2026-12-31',
    )
    expect(
      refusal(await endingAccess(kit.db, rights, new Date('2027-01-01T00:00:00Z'))),
    ).toMatchObject({ status: 404 })
  })

  it('says nothing of an access withdrawn, with no end, or to anyone else', async () => {
    const at = new Date('2026-12-15T12:00:00Z')
    // The back office and a team member whose access has no end: nothing.
    expect(
      refusal(await endingAccess(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), at)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await endingAccess(kit.db, await kit.rights(user('montclar-hugues'), 'investor'), at),
      ),
    ).toMatchObject({ status: 404 })
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2026-12-10T09:00:00Z') })
      .where(eq(t.accessGrant.id, grantId))
    expect(
      refusal(await endingAccess(kit.db, await kit.rights(ADVISER, 'investor'), at)),
    ).toMatchObject({ status: 404 })
  })

  it('reminds of the access that ends first, unless the order stays open after it', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const newOrder = async () =>
      value(
        await createInstitutional(kit.db, sales, {
          clientGroupId: GROUP,
          fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
          shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
          amount: 400_000_000,
        }),
      ).id
    const [a, b, c] = [await newOrder(), await newOrder(), await newOrder()]
    const grant = (over: Partial<typeof t.accessGrant.$inferInsert>) => ({
      userId: ADVISER,
      scope: 'subscription' as const,
      role: 'viewer' as const,
      startsAt: new Date('2026-01-01'),
      ...over,
    })
    // A through 31/12 (an order with no entity yet); B through 20/12; C, not started yet, through
    // 18/12: B's ends first among those in force.
    await kit.db.insert(t.accessGrant).values(grant({ subscriptionId: a, endsAt: END }))
    await kit.db
      .insert(t.accessGrant)
      .values(grant({ subscriptionId: b, endsAt: new Date('2026-12-21T00:00:00Z') }))
    await kit.db.insert(t.accessGrant).values(
      grant({
        subscriptionId: c,
        startsAt: new Date('2026-12-16'),
        endsAt: new Date('2026-12-19T00:00:00Z'),
      }),
    )
    const at = new Date('2026-12-15T12:00:00Z')
    const read = async () => endingAccess(kit.db, await kit.rights(ADVISER, 'investor'), at)
    expect(value(await read())).toMatchObject({ endsAt: '2026-12-20', entity: null })
    expect(value(await read()).admins).toContain('Hugues Montclar')
    // Never for another audience of the same person.
    expect(
      refusal(await endingAccess(kit.db, await kit.rights(ADVISER, 'backoffice'), at)),
    ).toMatchObject({ status: 404 })
    // B extended by a new invitation, through 31/03/2027: A's end now.
    await kit.db
      .insert(t.accessGrant)
      .values(grant({ subscriptionId: b, endsAt: new Date('2027-04-01T00:00:00Z') }))
    expect(value(await read()).endsAt).toBe('2026-12-31')
    // An access to the whole group, with no end: nothing ends.
    await kit.db
      .insert(t.accessGrant)
      .values(grant({ scope: 'client_group', clientGroupId: GROUP, endsAt: null }))
    expect(refusal(await read())).toMatchObject({ status: 404 })
  })
})

import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { acceptWelcome, welcomeScope } from './welcome'

/**
 * `GET me/welcome` (#721 point 19, D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`): what the
 * LP welcome says, by the reach of the session's own grants in force.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const HUGUES = seedId('user', 'montclar-hugues')
const NADEGE = seedId('user', 'montclar-nadege')
const GROUP = seedId('organisation', 'montclar-group')
const SC = seedId('holder', 'montclar-sc')
const SAS = seedId('holder', 'montclar-sas')
const DAY = 86_400_000

const scopeOf = async (userId: string) =>
  welcomeScope(kit.db, (await kit.as(userId, 'investor')).rights)

async function user(alias: string) {
  const [row] = await kit.db
    .insert(t.appUser)
    .values({
      email: `demo.mailbox+${alias}@example.test`,
      audience: 'investor',
      displayName: 'Lionel Faverolle',
    })
    .returning({ id: t.appUser.id })
  return row?.id as string
}

describe('what the LP welcome says (#721 point 19)', () => {
  it('a grant on the group: the team’s welcome, nothing more', async () => {
    expect(value(await scopeOf(HUGUES))).toEqual({ scope: 'group' })
  })

  it('a member of entities only: the entities by name, the highest role, the administrators', async () => {
    expect(value(await scopeOf(NADEGE))).toEqual({
      scope: 'entities',
      entities: [{ holderId: SC, name: 'SC Montclar Patrimoine' }],
      role: 'viewer',
      admins: ['Hugues Montclar'],
      roles: [{ entity: 'SC Montclar Patrimoine', role: 'viewer' }],
    })
    // A second entity, as preparer; and a company in no group (an adviser's client), left out.
    const added = await kit.db
      .insert(t.accessGrant)
      .values([
        { userId: NADEGE, scope: 'holder', holderId: SAS, role: 'preparer', startsAt: new Date(0) },
        {
          userId: NADEGE,
          scope: 'holder',
          holderId: seedId('holder', 'company-santerre-participations'),
          role: 'signatory',
          startsAt: new Date(0),
        },
      ])
      .returning({ id: t.accessGrant.id })
    const scope = value(await scopeOf(NADEGE))
    expect(scope).toEqual({
      scope: 'entities',
      entities: [
        { holderId: SAS, name: 'Corbélie Participations SAS' },
        { holderId: SC, name: 'SC Montclar Patrimoine' },
      ],
      role: 'preparer',
      admins: ['Hugues Montclar'],
      // The role on each entity (D1 (suite) v22, #723 point 20.8).
      roles: [
        { entity: 'Corbélie Participations SAS', role: 'preparer' },
        { entity: 'SC Montclar Patrimoine', role: 'viewer' },
      ],
    })
    for (const g of added) await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, g.id))
  })

  it('a grant on the group wins over grants on its entities', async () => {
    const [g] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: NADEGE,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date(0),
      })
      .returning({ id: t.accessGrant.id })
    expect(value(await scopeOf(NADEGE))).toEqual({ scope: 'group' })
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, g?.id as string))
  })

  it('an outside adviser: the order, its group, who opened it, its last day, the fund, the entity once chosen', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const order = value(
      await createInstitutional(kit.db, sales, {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      }),
    )
    const ADVISER = await user('lionel')
    const now = Date.now()
    // Its last day, 31 March 2027: the end is stored as the start of the next day.
    await kit.db.insert(t.accessGrant).values([
      {
        userId: ADVISER,
        scope: 'subscription',
        subscriptionId: order.id,
        role: 'preparer',
        grantedBy: HUGUES,
        startsAt: new Date(now - DAY),
        endsAt: new Date('2027-04-01T00:00:00Z'),
        createdAt: new Date(now - 2 * DAY),
      },
      {
        userId: ADVISER,
        scope: 'subscription',
        subscriptionId: order.id,
        role: 'viewer',
        grantedBy: PEOPLE.sales,
        startsAt: new Date(now - DAY),
        endsAt: new Date('2027-02-01T00:00:00Z'),
        createdAt: new Date(now - DAY),
      },
    ])
    expect(value(await scopeOf(ADVISER))).toEqual({
      scope: 'subscription',
      subscriptionId: order.id,
      role: 'preparer',
      group: 'Groupe Montclar',
      setBy: 'Hugues Montclar',
      endsOn: '2027-03-31',
      fund: '1vest Scale-up Fund IV',
      entity: null,
    })
    // The entity chosen: it is named.
    await kit.db
      .update(t.subscription)
      .set({ holderId: SAS })
      .where(eq(t.subscription.id, order.id))
    expect(value(await scopeOf(ADVISER))).toMatchObject({
      entity: 'Corbélie Participations SAS',
      group: 'Groupe Montclar',
    })
    // A grant with no end on the order: the access has no last day.
    const [open] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: ADVISER,
        scope: 'subscription',
        subscriptionId: order.id,
        role: 'viewer',
        startsAt: new Date(now - DAY),
        createdAt: new Date(now - 3 * DAY),
      })
      .returning({ id: t.accessGrant.id })
    expect(value(await scopeOf(ADVISER))).toMatchObject({ endsOn: null, setBy: 'Hugues Montclar' })
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, open?.id as string))
    // A second order granted later answers instead.
    const second = value(
      await createInstitutional(kit.db, sales, {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      }),
    )
    await kit.db.insert(t.accessGrant).values({
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: second.id,
      role: 'viewer',
      startsAt: new Date(now - DAY),
      createdAt: new Date(now),
    })
    expect(value(await scopeOf(ADVISER))).toMatchObject({
      subscriptionId: second.id,
      role: 'viewer',
      setBy: null,
      endsOn: null,
      entity: null,
    })
    // Later grants on a third order that are not in force never answer: withdrawn, to come, ended.
    const third = value(
      await createInstitutional(kit.db, sales, {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      }),
    )
    const stale = { userId: ADVISER, scope: 'subscription' as const, subscriptionId: third.id }
    await kit.db.insert(t.accessGrant).values([
      {
        ...stale,
        role: 'preparer',
        startsAt: new Date(now - DAY),
        revokedAt: new Date(now - 1000),
        createdAt: new Date(now + 1000),
      },
      {
        ...stale,
        role: 'preparer',
        startsAt: new Date(now + DAY),
        createdAt: new Date(now + 2000),
      },
      {
        ...stale,
        role: 'preparer',
        startsAt: new Date(now - 2 * DAY),
        endsAt: new Date(now - DAY),
        createdAt: new Date(now + 3000),
      },
    ])
    const adviser = value(await scopeOf(ADVISER))
    expect(adviser).toMatchObject({ subscriptionId: second.id, group: 'Groupe Montclar' })
    // Names only, in the adviser's answer too: no address, no account id of who opened it.
    const text = JSON.stringify(adviser)
    expect(text.includes('@') || text.includes(HUGUES) || text.includes(PEOPLE.sales)).toBe(false)
    // Every grant past its last day: nothing left to welcome.
    await kit.db
      .update(t.accessGrant)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(t.accessGrant.userId, ADVISER))
    expect(refusal(await scopeOf(ADVISER))).toMatchObject({ status: 404 })
  })

  it('a grant on the order of a company in no group (an adviser’s client): no LP welcome, read or passed', async () => {
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, seedId('holder', 'company-santerre-participations')))
      .limit(1)
    if (!order) throw new Error('no order of the company')
    const ADVISER = await user('conseil-societe')
    await kit.db.insert(t.accessGrant).values({
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: order.id,
      role: 'preparer',
      startsAt: new Date(Date.now() - DAY),
    })
    expect(refusal(await scopeOf(ADVISER))).toMatchObject({ status: 404 })
    const w = await kit.as(ADVISER, 'investor')
    expect(refusal(await acceptWelcome(kit.db, w, 'fr', false))).toMatchObject({ status: 403 })
  })

  it('a team administrator of an entity reads it: the reader’s role', async () => {
    const [g] = await kit.db
      .update(t.accessGrant)
      .set({ role: 'team_admin' })
      .where(and(eq(t.accessGrant.userId, NADEGE), eq(t.accessGrant.holderId, SC)))
      .returning({ id: t.accessGrant.id })
    expect(value(await scopeOf(NADEGE))).toMatchObject({
      scope: 'entities',
      role: 'viewer',
      roles: [{ entity: 'SC Montclar Patrimoine', role: 'viewer' }],
    })
    // Two grants on one entity, a reader's then a preparer's: the entity's highest.
    const [more] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: NADEGE,
        scope: 'holder',
        holderId: SC,
        role: 'preparer',
        startsAt: new Date(0),
      })
      .returning({ id: t.accessGrant.id })
    expect(value(await scopeOf(NADEGE))).toMatchObject({
      roles: [{ entity: 'SC Montclar Patrimoine', role: 'preparer' }],
    })
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, more?.id as string))
    await kit.db
      .update(t.accessGrant)
      .set({ role: 'viewer' })
      .where(eq(t.accessGrant.id, g?.id as string))
  })

  it('an adviser’s grants on the order not in force are not read: withdrawn, to come, ended', async () => {
    const order = value(
      await createInstitutional(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      }),
    )
    const ADVISER = await user('conseil-retire')
    const now = Date.now()
    const on = { userId: ADVISER, scope: 'subscription' as const, subscriptionId: order.id }
    await kit.db.insert(t.accessGrant).values([
      {
        ...on,
        role: 'viewer',
        startsAt: new Date(now - DAY),
        endsAt: new Date('2027-02-01T00:00:00Z'),
        createdAt: new Date(now - DAY),
      },
      {
        ...on,
        role: 'preparer',
        grantedBy: HUGUES,
        startsAt: new Date(now - DAY),
        revokedAt: new Date(now - 1000),
        createdAt: new Date(now),
      },
      {
        ...on,
        role: 'preparer',
        grantedBy: HUGUES,
        startsAt: new Date(now + DAY),
        createdAt: new Date(now + 1000),
      },
      {
        ...on,
        role: 'preparer',
        grantedBy: HUGUES,
        startsAt: new Date(now - 3 * DAY),
        endsAt: new Date(now - DAY),
        createdAt: new Date(now + 2000),
      },
    ])
    expect(value(await scopeOf(ADVISER))).toMatchObject({
      subscriptionId: order.id,
      role: 'viewer',
      setBy: null,
      endsOn: '2027-01-31',
    })
  })

  it('a retail investor: 404; another audience: 403', async () => {
    expect(refusal(await scopeOf(PEOPLE.client))).toMatchObject({ status: 404 })
    for (const w of [await kit.adviser(), await kit.middle()]) {
      expect(refusal(await welcomeScope(kit.db, w.rights))).toMatchObject({ status: 403 })
    }
  })

  it('names only: never an address or an account id but the order’s and the entities’', async () => {
    const text = JSON.stringify([value(await scopeOf(NADEGE)), value(await scopeOf(HUGUES))])
    expect(text.includes('@')).toBe(false)
    expect(text.includes(HUGUES)).toBe(false)
  })
})

import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { acceptWelcome } from './welcome'

/** INV-04: the retail-client notice accepted once, with the language (the owner, 2026-11-30). */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const me = async () =>
  (
    await kit.db
      .select({ at: t.appUser.noticeAcceptedAt, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
  )[0]

describe('the welcome sheet (INV-04)', () => {
  it('keeps the first acceptance, and a later call changes the language only', async () => {
    // The seed's clients are past the notice: client 1, as one who has not accepted it.
    expect((await me())?.at instanceof Date).toBe(true)
    await kit.db
      .update(t.appUser)
      .set({ noticeAcceptedAt: null })
      .where(eq(t.appUser.id, PEOPLE.client))
    const first = await kit.as(PEOPLE.client, 'investor', new Date('2026-11-30T08:00:00Z'))
    const accepted = value(await acceptWelcome(kit.db, first, 'en'))
    expect(accepted).toEqual({ noticeAcceptedAt: new Date('2026-11-30T08:00:00Z'), locale: 'en' })
    const later = await kit.as(PEOPLE.client, 'investor', new Date('2026-12-01T08:00:00Z'))
    value(await acceptWelcome(kit.db, later, 'fr'))
    expect(await me()).toEqual({ at: new Date('2026-11-30T08:00:00Z'), locale: 'fr' })
    const events = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'user.notice_accepted'))
    expect(events).toHaveLength(1)
  })

  it('is the investor’s own: refused to staff, an adviser and on behalf, and to an unknown language', async () => {
    for (const w of [await kit.adviser(), await kit.middle()]) {
      expect(refusal(await acceptWelcome(kit.db, w, 'fr'))).toMatchObject({ status: 403 })
    }
    const onBehalf = { ...(await kit.client()), onBehalfOfHolderId: CLIENT_HOLDER }
    expect(refusal(await acceptWelcome(kit.db, onBehalf, 'fr'))).toMatchObject({ status: 403 })
    expect(refusal(await acceptWelcome(kit.db, await kit.client(), 'de'))).toMatchObject({
      status: 400,
      fields: { locale: 'fr|en' },
    })
  })
})

/**
 * « Bienvenue » for an LP team (D1 v270 `BienvenueInstit`, #721 point 16): the same gate passed
 * without the retail-client notice, recorded as `user.welcomed`, to a member of a client group only.
 */
describe('the welcome without the notice (BienvenueInstit)', () => {
  const HUGUES = seedId('user', 'montclar-hugues')
  const NADEGE = seedId('user', 'montclar-nadege')
  const gate = async (id: string) =>
    (
      await kit.db
        .select({ at: t.appUser.noticeAcceptedAt, locale: t.appUser.locale })
        .from(t.appUser)
        .where(eq(t.appUser.id, id))
    )[0]
  const actions = async (id: string) =>
    (
      await kit.db
        .select({ action: t.timelineEvent.action })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectType, 'user'), eq(t.timelineEvent.subjectId, id)))
    )
      .map((r) => r.action)
      .filter((a) => a === 'user.welcomed' || a === 'user.notice_accepted')
  const fresh = async (id: string) =>
    kit.db.update(t.appUser).set({ noticeAcceptedAt: null }).where(eq(t.appUser.id, id))

  it('passes the gate and records `user.welcomed`, never the notice; a later pass changes the language only', async () => {
    await fresh(HUGUES)
    const first = await kit.as(HUGUES, 'investor', new Date('2026-12-07T08:00:00Z'))
    expect(value(await acceptWelcome(kit.db, first, 'fr', false))).toEqual({
      noticeAcceptedAt: new Date('2026-12-07T08:00:00Z'),
      locale: 'fr',
    })
    const later = await kit.as(HUGUES, 'investor', new Date('2026-12-08T08:00:00Z'))
    value(await acceptWelcome(kit.db, later, 'en', false))
    expect(await gate(HUGUES)).toEqual({ at: new Date('2026-12-07T08:00:00Z'), locale: 'en' })
    expect(await actions(HUGUES)).toEqual(['user.welcomed'])
  })

  it('records the notice once when one who passed without accepts it later, the gate’s date kept', async () => {
    // Its own member, so the test holds alone: Quercine's team administrator, passed without.
    const ADMIN = seedId('user', 'lp2-admin')
    await fresh(ADMIN)
    const without = await kit.as(ADMIN, 'investor', new Date('2026-12-07T08:00:00Z'))
    value(await acceptWelcome(kit.db, without, 'en', false))
    const withNotice = await kit.as(ADMIN, 'investor', new Date('2026-12-09T08:00:00Z'))
    value(await acceptWelcome(kit.db, withNotice, 'fr', true))
    value(await acceptWelcome(kit.db, withNotice, 'fr', true))
    expect(await gate(ADMIN)).toEqual({ at: new Date('2026-12-07T08:00:00Z'), locale: 'fr' })
    expect((await actions(ADMIN)).sort()).toEqual(['user.notice_accepted', 'user.welcomed'])
  })

  it('is open to a reader of one legal entity of the group', async () => {
    await fresh(NADEGE)
    const reader = await kit.as(NADEGE, 'investor', new Date('2026-12-07T09:00:00Z'))
    value(await acceptWelcome(kit.db, reader, 'fr', false))
    expect(await actions(NADEGE)).toEqual(['user.welcomed'])
  })

  it('records nothing for a seeded account past the gate, with no `user.welcomed`', async () => {
    const SEEDED = seedId('user', 'lp3-contact')
    expect((await gate(SEEDED))?.at instanceof Date).toBe(true)
    const before = await actions(SEEDED)
    const later = await kit.as(SEEDED, 'investor', new Date('2026-12-08T08:00:00Z'))
    value(await acceptWelcome(kit.db, later, 'fr', true))
    value(await acceptWelcome(kit.db, later, 'fr'))
    expect(await actions(SEEDED)).toEqual(before)
  })

  it('is refused to the signatory of a company in no group (an adviser’s client)', async () => {
    const signatory = {
      ...(await kit.as(PEOPLE.client, 'investor', new Date('2026-12-07T11:00:00Z'))),
    }
    signatory.rights = {
      ...signatory.rights,
      grants: [
        {
          scope: 'holder',
          targetId: seedId('holder', 'company-santerre-participations'),
          role: 'signatory',
        },
      ],
    }
    expect(refusal(await acceptWelcome(kit.db, signatory, 'fr', false))).toMatchObject({
      status: 403,
    })
  })

  it('is open to an outside adviser on an LP’s subscription, refused once the grant has expired (#721 point 16)', async () => {
    // Handed over before the entity is chosen: the group's order, no holder yet.
    const sub = value(
      await createInstitutional(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
      }),
    )
    const [adviser] = await kit.db
      .insert(t.appUser)
      .values({
        email: 'demo.mailbox+conseil-externe@example.test',
        audience: 'investor',
        displayName: 'Conseil externe',
      })
      .returning({ id: t.appUser.id })
    const ADVISER = adviser?.id as string
    await kit.db.insert(t.accessGrant).values({
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: sub.id,
      role: 'preparer',
      startsAt: new Date(Date.now() - 86_400_000),
      endsAt: new Date(Date.now() + 90 * 86_400_000),
    })
    // A second grant on the same order: still one order, still an outside adviser.
    await kit.db.insert(t.accessGrant).values({
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: sub.id,
      role: 'viewer',
      startsAt: new Date(Date.now() - 86_400_000),
    })
    const inForce = await kit.as(ADVISER, 'investor', new Date('2026-12-07T12:00:00Z'))
    value(await acceptWelcome(kit.db, inForce, 'fr', false))
    expect(await actions(ADVISER)).toEqual(['user.welcomed'])
    // A retail investor who also reads that subscription is not an outside adviser: 403.
    const retail = await kit.as(PEOPLE.client, 'investor')
    retail.rights = {
      ...retail.rights,
      grants: [
        ...retail.rights.grants,
        { scope: 'subscription', targetId: sub.id, role: 'viewer' },
      ],
    }
    expect(refusal(await acceptWelcome(kit.db, retail, 'fr', false))).toMatchObject({
      status: 403,
    })
    // An adviser who also holds a grant on a retail order is no outside adviser: 403.
    const [retailOrder] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(ne(t.subscription.channel, 'institutional'))
      .limit(1)
    if (!retailOrder) throw new Error('no retail order')
    const [mixed] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: ADVISER,
        scope: 'subscription',
        subscriptionId: retailOrder.id,
        role: 'viewer',
        startsAt: new Date(Date.now() - 86_400_000),
      })
      .returning({ id: t.accessGrant.id })
    await fresh(ADVISER)
    const both = await kit.as(ADVISER, 'investor')
    expect(refusal(await acceptWelcome(kit.db, both, 'fr', false))).toMatchObject({ status: 403 })
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, mixed?.id as string))
    // The access's last day passed: the grant is no longer in force.
    await fresh(ADVISER)
    await kit.db
      .update(t.accessGrant)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(t.accessGrant.userId, ADVISER))
    const expired = await kit.as(ADVISER, 'investor', new Date())
    expect(refusal(await acceptWelcome(kit.db, expired, 'fr', false))).toMatchObject({
      status: 403,
    })
    expect(await actions(ADVISER)).toEqual(['user.welcomed'])
  })

  it('is refused to a retail investor, who writes nothing; and `notice` is a boolean', async () => {
    await fresh(PEOPLE.client)
    const before = await actions(PEOPLE.client)
    const client = await kit.as(PEOPLE.client, 'investor', new Date('2026-12-07T10:00:00Z'))
    expect(refusal(await acceptWelcome(kit.db, client, 'fr', false))).toMatchObject({ status: 403 })
    expect(await gate(PEOPLE.client)).toMatchObject({ at: null })
    expect(await actions(PEOPLE.client)).toEqual(before)
    expect(refusal(await acceptWelcome(kit.db, client, 'fr', 'no'))).toMatchObject({
      status: 400,
      fields: { notice: 'boolean' },
    })
  })
})

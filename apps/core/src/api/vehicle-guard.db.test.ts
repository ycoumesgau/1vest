import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { act, createInstitutional } from '../domain/subscriptions/service'
import { startLinkTo, value } from '../domain/test-kit'
import { writer } from '../domain/write'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * INV-60 through the generic act (#721 point 10 a): `POST subscriptions/{id}/actions/
 * select_vehicle` refuses an entity whose current file is restricted (foundations 6.3, 8.4; D1
 * v271 « Restreinte ») or refused by compliance (D1 v276 « Dossier refusé »), as INV-60's own
 * route does: nothing chosen, nothing written to the timeline.
 */
const GROUP = seedId('organisation', 'lp2-group')
const RETRAITE = seedId('holder', 'lp2-retraite')
const VIE = seedId('holder', 'lp2-vie')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const CLASS_I = shareClassId('onevest-scale-up-fund-iv', 'I')

let kit: RouteKit
let lp: string

beforeAll(async () => {
  kit = await openRoutes()
  // INV-03, « Je m'en occupe »: the LP contact prepares the group's orders.
  await kit.db.insert(t.accessGrant).values({
    userId: seedId('user', 'lp2-admin'),
    scope: 'client_group',
    clientGroupId: GROUP,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
  lp = await kit.signIn('lp2-admin', 'investor')
}, 120_000)

afterAll(async () => {
  await kit?.close()
})

/** BO-23 with the class Salesforce gives, then the start link (E3): `invited`. */
async function invited() {
  const sales = writer(
    await loadRights(kit.db, {
      sessionId: 'test',
      userId: seedId('user', 'staff-sales'),
      audience: 'backoffice',
    }),
  )
  const sub = value(
    await createInstitutional(kit.db, sales, {
      clientGroupId: GROUP,
      fundId: SCALE_UP_IV,
      amount: 1_000_000_000,
    }),
  )
  await kit.db
    .update(t.subscription)
    .set({ shareClassId: CLASS_I })
    .where(eq(t.subscription.id, sub.id))
  value(await act(kit.db, sales, sub.id, 'invite', startLinkTo('contact-institutionnel')))
  return sub.id
}

const choose = (id: string, holderId: string) =>
  kit.call(
    'POST',
    '[audience]/subscriptions/[id]/actions/[action]',
    { audience: 'investor', id, action: 'select_vehicle' },
    { token: lp, body: { holderId, shareClassId: CLASS_I } },
  )

const linesOf = async (id: string) =>
  (
    await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, id))
  ).map((l) => l.action)

it('refuses a restricted or refused entity through the generic act, and takes another', async () => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
  try {
    for (const [status, current] of [
      ['restricted', 'file_restricted'],
      ['rejected', 'file_rejected'],
    ] as const) {
      const id = await invited()
      const before = await linesOf(id)
      await kit.db
        .update(t.investorFile)
        .set({ status })
        .where(eq(t.investorFile.id, file?.id as string))
      const refused = await choose(id, RETRAITE)
      expect([status, refused.status, refused.body.error, refused.body.status]).toEqual([
        status,
        409,
        'wrong_status',
        current,
      ])
      const [still] = await kit.db
        .select({ status: t.subscription.status, holderId: t.subscription.holderId })
        .from(t.subscription)
        .where(eq(t.subscription.id, id))
      expect([status, still?.status, still?.holderId]).toEqual([status, 'invited', null])
      expect(await linesOf(id)).toEqual(before)
      // Another entity of the group, its file approved, is taken by the same door.
      const taken = await choose(id, VIE)
      expect([status, taken.status, taken.body.holderId]).toEqual([status, 200, VIE])
    }
  } finally {
    await kit.db
      .update(t.investorFile)
      .set({ status: file?.status })
      .where(eq(t.investorFile.id, file?.id as string))
  }
})

it("tells nothing of another tenant's file: a holder outside the group is the same 400", async () => {
  // Retail client 1's holder, whose id a caller may compute: its file's state never shows.
  const outsider = seedId('holder', 'client-1')
  const [file] = await kit.db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, outsider), eq(t.investorFile.isCurrent, 'yes')))
  const id = await invited()
  try {
    const answers = []
    for (const status of ['approved', 'restricted', 'rejected'] as const) {
      await kit.db
        .update(t.investorFile)
        .set({ status })
        .where(eq(t.investorFile.id, file?.id as string))
      const refused = await choose(id, outsider)
      answers.push([status, refused.status, refused.body])
    }
    const same = { error: 'invalid', fields: { holderId: 'not_in_the_group' } }
    expect(answers).toEqual([
      ['approved', 400, same],
      ['restricted', 400, same],
      ['rejected', 400, same],
    ])
  } finally {
    await kit.db
      .update(t.investorFile)
      .set({ status: file?.status })
      .where(eq(t.investorFile.id, file?.id as string))
  }
})

it('tells a preparer of one order nothing of the group: the same 400 whatever the file', async () => {
  // LP 3's contact prepares this one order only (`scope: subscription`): no entity of the group
  // is theirs to reach (PRD 10.1, « that card and its documents, and nothing else »).
  const id = await invited()
  const [grant] = await kit.db
    .insert(t.accessGrant)
    .values({
      userId: seedId('user', 'lp3-contact'),
      scope: 'subscription',
      subscriptionId: id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    .returning({ id: t.accessGrant.id })
  const one = await kit.signIn('lp3-contact', 'investor')
  const [file] = await kit.db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
  try {
    const answers = []
    for (const status of ['approved', 'restricted', 'rejected'] as const) {
      await kit.db
        .update(t.investorFile)
        .set({ status })
        .where(eq(t.investorFile.id, file?.id as string))
      const refused = await kit.call(
        'POST',
        '[audience]/subscriptions/[id]/actions/[action]',
        { audience: 'investor', id, action: 'select_vehicle' },
        { token: one, body: { holderId: RETRAITE, shareClassId: CLASS_I } },
      )
      answers.push([status, refused.status, refused.body])
    }
    const same = { error: 'invalid', fields: { holderId: 'not_in_the_group' } }
    expect(answers).toEqual([
      ['approved', 400, same],
      ['restricted', 400, same],
      ['rejected', 400, same],
    ])
    const [still] = await kit.db
      .select({ status: t.subscription.status, holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
    expect([still?.status, still?.holderId]).toEqual(['invited', null])
  } finally {
    await kit.db
      .update(t.investorFile)
      .set({ status: file?.status })
      .where(eq(t.investorFile.id, file?.id as string))
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
  }
})

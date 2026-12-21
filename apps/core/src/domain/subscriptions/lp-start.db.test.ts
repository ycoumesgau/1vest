import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { commitmentMissing } from '../institutional/commitment'
import type { Outcome } from '../outcome'
import { getSubscription } from '../reads'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { act, createInstitutional, setCommitmentAmount } from './service'

/**
 * The owner, 7 December 2026: « Souscrire » of an LP team member opens the institutional
 * journey; the sales side must know. Hugues Montclar is his group's administrator and preparer.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const as = async (key: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const GROUP = seedId('organisation', 'montclar-group')
const SC = seedId('holder', 'montclar-sc')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const OTHER_SALES = '00000000-0000-4000-8000-00000000a1e5'

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // A second sales user, who owns no group: told only when Montclar has no active owner.
  await conn.db.insert(t.appUser).values({
    id: OTHER_SALES,
    email: 'demo.mailbox+bo-sales-2@example.test',
    audience: 'backoffice',
    displayName: 'Second Commercial',
  })
  await conn.db.insert(t.staffRole).values({ userId: OTHER_SALES, role: 'sales' })
})

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

const toldOf = async (subjectId: string) =>
  (
    await conn.db
      .select({ userId: t.notification.recipientUserId, code: t.notification.code })
      .from(t.notification)
      .where(eq(t.notification.subjectId, subjectId))
  ).map((n) => `${n.userId}:${n.code}`)

describe('an LP preparer starts a subscription of the group', () => {
  it('is born invited, so the journey opens at INV-60, and its sales owner is told', async () => {
    const hugues = await as('montclar-hugues', 'investor')
    const sub = value(
      await createInstitutional(conn.db, hugues, {
        clientGroupId: GROUP,
        fundId: VCE3,
        shareClassId: VCE3_A,
      }),
    )
    expect(sub).toMatchObject({
      status: 'invited',
      ownerRole: 'lp_contact',
      channel: 'institutional',
      clientGroupId: GROUP,
      shareClassId: VCE3_A,
      initiatorUserId: user('montclar-hugues'),
    })
    const [created] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          eq(t.timelineEvent.action, 'subscription.created'),
        ),
      )
    expect(created?.after).toEqual({
      status: 'invited',
      channel: 'institutional',
      startedBy: 'lp',
    })
    // Its origin, read by the back office (« Lancée par le client », D3 v208) and by the client
    // (« lancée par vous », D1 suite v11), #910.
    const read = async (key: string, audience: Audience) => {
      const r = await getSubscription(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }),
        sub.id,
      )
      if (!r.ok) throw new Error('unread')
      return (r.value as { startedBy?: unknown }).startedBy
    }
    const words = async (key: string, audience: Audience) => {
      const r = await getSubscription(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }),
        sub.id,
      )
      if (!r.ok) throw new Error('unread')
      const v = r.value as { statusKey: unknown; invitedBy?: unknown }
      return [v.statusKey, 'invitedBy' in v ? v.invitedBy : 'absent']
    }
    expect(await words('montclar-hugues', 'investor')).toEqual([
      'status.investor.invited',
      'absent',
    ])
    expect(await words('staff-sales', 'backoffice')).toEqual(['status.backoffice.lp_started', null])
    const started = {
      by: 'client',
      userId: user('montclar-hugues'),
      name: 'Hugues Montclar',
      at: new Date(sub.createdAt).toISOString(),
    }
    expect(await read('montclar-hugues', 'investor')).toEqual(started)
    expect(await read('staff-sales', 'backoffice')).toEqual(started)
    // Only the group's owner, not the other sales user.
    expect(await toldOf(sub.id)).toEqual([`${user('staff-sales')}:OWNER`])
    // A second click takes him back to it: no second subscription, no second notice.
    const again = value(
      await createInstitutional(conn.db, hugues, {
        clientGroupId: GROUP,
        fundId: VCE3,
        shareClassId: VCE3_A,
      }),
    )
    expect(again.id).toBe(sub.id)
    expect(await toldOf(sub.id)).toEqual([`${user('staff-sales')}:OWNER`])
    // INV-60: he chooses the group's entity that subscribes.
    expect(
      value(
        await act(conn.db, hugues, sub.id, 'select_vehicle', {
          holderId: SC,
          shareClassId: VCE3_A,
        }),
      ),
    ).toMatchObject({ status: 'vehicle_selected', holderId: SC })
    // INV-67 (the owner, 7 December 2026): he enters the amount; the class's minimum holds, a
    // reader of the entity may not, and sales is told of each amount set.
    expect(await setCommitmentAmount(conn.db, hugues, sub.id, 100)).toMatchObject({
      ok: false,
      status: 400,
      fields: { amount: expect.any(String) },
    })
    expect(
      (await setCommitmentAmount(conn.db, await as('montclar-nadege', 'investor'), sub.id, 5e8)).ok,
    ).toBe(false)
    const set = value(await setCommitmentAmount(conn.db, hugues, sub.id, 500_000_000))
    expect(set.amount).toBe(500_000_000)
    expect(commitmentMissing(set, true, false)).not.toContain('amount')
    // (The vehicle chosen tells the group's other members, PROGRESS; not counted here.)
    expect((await toldOf(sub.id)).filter((n) => n.endsWith(':OWNER'))).toEqual([
      `${user('staff-sales')}:OWNER`,
      `${user('staff-sales')}:OWNER`,
    ])
    const [amountSet] = await conn.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          eq(t.timelineEvent.action, 'subscription.amount_set'),
        ),
      )
    expect(amountSet).toEqual({ before: { amount: null }, after: { amount: 500_000_000 } })
    // The team's own amount sent again records nothing: there is nothing of 1vest's to confirm.
    value(await setCommitmentAmount(conn.db, hugues, sub.id, 500_000_000))
    const confirmed = await conn.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          eq(t.timelineEvent.action, 'subscription.amount_confirmed'),
        ),
      )
    expect(confirmed.length).toBe(0)
  })

  it('tells every sales user when the group has no sales owner', async () => {
    await conn.db
      .update(t.organisation)
      .set({ ownerUserId: null })
      .where(eq(t.organisation.id, GROUP))
    try {
      const sub = value(
        await createInstitutional(conn.db, await as('montclar-hugues', 'investor'), {
          clientGroupId: GROUP,
          fundId: VCE3,
          shareClassId: VCE3_A,
        }),
      )
      const sales = await conn.db
        .select({ userId: t.staffRole.userId })
        .from(t.staffRole)
        .where(eq(t.staffRole.role, 'sales'))
      expect(sales.length).toBeGreaterThan(0)
      expect((await toldOf(sub.id)).sort()).toEqual(
        [...new Set(sales.map((s) => `${s.userId}:OWNER`))].sort(),
      )
    } finally {
      await conn.db
        .update(t.organisation)
        .set({ ownerUserId: user('staff-sales') })
        .where(eq(t.organisation.id, GROUP))
    }
  })

  it('tells every sales user when the group’s owner is disabled', async () => {
    await conn.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(eq(t.appUser.id, user('staff-sales')))
    try {
      const sub = value(
        await createInstitutional(conn.db, await as('montclar-hugues', 'investor'), {
          clientGroupId: GROUP,
          fundId: VCE3,
          shareClassId: shareClassId('onevest-capital-europe-3', 'D'),
        }),
      ).id
      // The disabled owner is filtered out by `notify`; the other sales user is told.
      expect(await toldOf(sub)).toEqual([`${OTHER_SALES}:OWNER`])
    } finally {
      await conn.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, user('staff-sales')))
    }
  })

  it('never starts a fund subscribed through an adviser only (INV-31)', async () => {
    expect(
      await createInstitutional(conn.db, await as('montclar-hugues', 'investor'), {
        clientGroupId: GROUP,
        fundId: seedId('fund', 'vyo-onevest-yield-opportunities'),
        shareClassId: shareClassId('vyo-onevest-yield-opportunities', 'A1'),
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { fundId: 'adviser_only' } })
  })

  it('needs a class, and the right to prepare: an administrator alone or a reader is refused', async () => {
    expect(
      await createInstitutional(conn.db, await as('montclar-hugues', 'investor'), {
        clientGroupId: GROUP,
        fundId: VCE3,
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { shareClassId: 'required' } })
    // Quercine's administrator holds no preparer's role on her group.
    expect(
      await createInstitutional(conn.db, await as('lp2-admin', 'investor'), {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: VCE3,
        shareClassId: VCE3_A,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    // The accountant reads one entity of Montclar, not the group.
    const refused = await createInstitutional(conn.db, await as('montclar-nadege', 'investor'), {
      clientGroupId: GROUP,
      fundId: VCE3,
      shareClassId: VCE3_A,
    })
    expect(refused.ok).toBe(false)
    const count = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.initiatorUserId, user('montclar-nadege')))
    expect(count).toEqual([])
  })
})

describe('INV-67 « Montant de l’engagement »', () => {
  it('is closed once a signature is given, and to a retail order', async () => {
    const hugues = await as('montclar-hugues', 'investor')
    const sub = value(
      await createInstitutional(conn.db, hugues, {
        clientGroupId: GROUP,
        fundId: VCE3,
        shareClassId: shareClassId('onevest-capital-europe-3', 'E'),
      }),
    )
    // Before the vehicle, the commitment is not open.
    expect(await setCommitmentAmount(conn.db, hugues, sub.id, 500_000_000)).toMatchObject({
      ok: false,
      status: 409,
    })
    value(
      await act(conn.db, hugues, sub.id, 'select_vehicle', {
        holderId: SC,
        shareClassId: shareClassId('onevest-capital-europe-3', 'E'),
      }),
    )
    await conn.db.insert(t.signature).values({
      subscriptionId: sub.id,
      subject: 'subscription_form',
      signatoryUserId: user('montclar-hugues'),
      method: 'email_code',
      documentFingerprint: 'x',
      signedAt: new Date(),
    })
    expect(await setCommitmentAmount(conn.db, hugues, sub.id, 500_000_000)).toMatchObject({
      ok: false,
      status: 409,
      gate: 'signatures',
    })
  })

  it('records no confirmation of an amount the team entered itself when it started (#721 25.6)', async () => {
    const hugues = await as('montclar-hugues', 'investor')
    const classE = shareClassId('onevest-capital-europe-3', 'E')
    const sub = value(
      await createInstitutional(conn.db, hugues, {
        clientGroupId: GROUP,
        fundId: VCE3,
        shareClassId: classE,
        amount: 500_000_000,
      }),
    )
    value(
      await act(conn.db, hugues, sub.id, 'select_vehicle', { holderId: SC, shareClassId: classE }),
    )
    value(await setCommitmentAmount(conn.db, hugues, sub.id, 500_000_000))
    const lines = await conn.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          inArray(t.timelineEvent.action, [
            'subscription.amount_set',
            'subscription.amount_confirmed',
          ]),
        ),
      )
    expect(lines).toEqual([])
  })
  it('names who sent the invitation of an order sales started, to the back office only (D3 v208)', async () => {
    const sales = await as('staff-sales', 'backoffice')
    const sub = value(
      await createInstitutional(conn.db, sales, {
        clientGroupId: GROUP,
        fundId: VCE3,
        amount: 500_000_000,
      }),
    )
    value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-montclar')))
    const [sent] = await conn.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          eq(t.timelineEvent.action, 'subscription.invite'),
        ),
      )
    const [me] = await conn.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, user('staff-sales')))
    const read = async (key: string, audience: Audience) => {
      const r = await getSubscription(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }),
        sub.id,
      )
      if (!r.ok) throw new Error('unread')
      const v = r.value as { statusKey: unknown; startedBy?: unknown; invitedBy?: unknown }
      return [v.statusKey, v.startedBy, 'invitedBy' in v ? v.invitedBy : 'absent']
    }
    expect(await read('staff-sales', 'backoffice')).toEqual([
      'status.backoffice.invited',
      { by: 'onevest' },
      { name: me?.name, at: new Date(sent?.at ?? 0).toISOString() },
    ])
    expect(await read('montclar-hugues', 'investor')).toEqual([
      'status.investor.invited',
      { by: 'onevest' },
      'absent',
    ])
  })
  /** An order sales opened at an amount, the vehicle chosen by Hugues Montclar. */
  const openedBySales = async () => {
    const sales = await as('staff-sales', 'backoffice')
    const classE = shareClassId('onevest-capital-europe-3', 'E')
    const sub = value(
      await createInstitutional(conn.db, sales, {
        clientGroupId: GROUP,
        fundId: VCE3,
        amount: 500_000_000,
      }),
    )
    value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-montclar')))
    value(
      await act(conn.db, await as('montclar-hugues', 'investor'), sub.id, 'select_vehicle', {
        holderId: SC,
        shareClassId: classE,
      }),
    )
    return sub.id
  }
  const amountLines = async (id: string) =>
    (
      await conn.db
        .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, id),
            inArray(t.timelineEvent.action, [
              'subscription.amount_set',
              'subscription.amount_confirmed',
            ]),
          ),
        )
    ).map((l) => [l.action, l.after])

  it('records the team’s confirmation of 1vest’s amount once, checked, sales not told (#721 25.6)', async () => {
    const hugues = await as('montclar-hugues', 'investor')
    const id = await openedBySales()
    // The class's minimum holds on any change; only 1vest's own amount, confirmed as it is,
    // skips it (core on #721 point 26, 8 December 2026; `tunnel.db.test.ts`).
    expect(await setCommitmentAmount(conn.db, hugues, id, 100)).toMatchObject({
      ok: false,
      status: 400,
      fields: { amount: expect.any(String) },
    })
    expect(await amountLines(id)).toEqual([])
    await conn.db
      .update(t.subscription)
      .set({ amount: 500_000_000 })
      .where(eq(t.subscription.id, id))
    // Kept unchanged, it is confirmed once, and sales is not told: nothing changed.
    const told = await toldOf(id)
    value(await setCommitmentAmount(conn.db, hugues, id, 500_000_000))
    value(await setCommitmentAmount(conn.db, hugues, id, 500_000_000))
    expect(await amountLines(id)).toEqual([
      ['subscription.amount_confirmed', { amount: 500_000_000 }],
    ])
    expect(await toldOf(id)).toEqual(told)
  })

  it('records no confirmation after a signature (#721 25.6)', async () => {
    const id = await openedBySales()
    await conn.db.insert(t.signature).values({
      subscriptionId: id,
      subject: 'subscription_form',
      signatoryUserId: user('montclar-hugues'),
      method: 'email_code',
      documentFingerprint: 'x',
      signedAt: new Date(),
    })
    expect(
      await setCommitmentAmount(conn.db, await as('montclar-hugues', 'investor'), id, 500_000_000),
    ).toMatchObject({ ok: false, status: 409, gate: 'signatures' })
    expect(await amountLines(id)).toEqual([])
  })
})

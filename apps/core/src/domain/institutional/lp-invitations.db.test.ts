import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { manage } from '../invitations/service'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { groupKey, inviteInstitutional, readInvitations } from './lp-invitations'

/**
 * BO-23 « Inviter un investisseur institutionnel » (D3 v152 `BO-23-nouvelle`, v226
 * `BO-23-invitation-etats`): the sales side's form and « Invitations envoyées ».
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const config = startLinkTo('x').invitation
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const as = async (key: string, audience: Audience = 'backoffice') =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const QUERCINE = seedId('organisation', 'lp2-group')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const EPD_VIII = seedId('fund', 'onevest-direct-lending-viii')
const PLANETARY = seedId('fund', 'onevest-climate-transition-fund')
const contact = (alias: string, name = 'Odile Ferrandi') => ({
  name,
  email: `demo.mailbox+${alias}@example.test`,
  position: 'Directrice financière',
})
const read = async (key = 'staff-sales') =>
  value(await readInvitations(conn.db, (await as(key)).rights, config))
const rowOf = async (subscriptionId: string) =>
  (await read()).rows.find((r) => r.subscriptionId === subscriptionId)
const statusOf = async (id: string) =>
  (await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id)))[0]?.status

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // Quercine's administrator has a right on the group since the first of January.
  await conn.db.insert(t.accessGrant).values({
    userId: user('lp2-admin'),
    scope: 'client_group',
    clientGroupId: QUERCINE,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('who invites', () => {
  it('is the sales side alone: the middle office reads and sends nothing here', async () => {
    const mo = await as('staff-middle-office')
    expect((await readInvitations(conn.db, mo.rights, config)).ok).toBe(false)
    const sent = await inviteInstitutional(conn.db, mo, config, {
      clientGroupId: QUERCINE,
      fundId: SCALE_UP_IV,
      contact: contact('mo'),
    })
    expect(sent.ok ? 200 : sent.status).toBe(403)
  })
})

describe('the form’s lists', () => {
  it('offers the open institutional funds only, and each group’s people with their access', async () => {
    const view = await read()
    expect(view.funds.map((f) => f.id).sort()).toEqual([EPD_VIII, SCALE_UP_IV, PLANETARY].sort())
    const quercine = view.groups.find((g) => g.id === QUERCINE)
    // Since their first right in force: the seed's, before the one given in January.
    const admin = quercine?.contacts.find((c) => c.accessSince !== null)
    expect(admin?.accessSince?.getTime()).toBeLessThan(new Date('2026-01-01').getTime())
  })
})

describe('« Envoyer l’invitation »', () => {
  it('says every missing or wrong field at once, and writes nothing', async () => {
    const sales = await as('staff-sales')
    const before = (await conn.db.select().from(t.subscription)).length
    const refused = await inviteInstitutional(conn.db, sales, config, {
      contact: { name: '', email: 'odile.ferrandi@caisse', position: '' },
    })
    expect(refused.ok ? null : 'fields' in refused && refused.fields).toEqual({
      clientGroupId: 'required',
      fundId: 'required',
      'contact.name': 'required',
      'contact.position': 'required',
      'contact.email': 'invalid',
    })
    const outside = await inviteInstitutional(conn.db, sales, config, {
      clientGroupId: QUERCINE,
      fundId: SCALE_UP_IV,
      contact: { ...contact('x'), email: 'odile.ferrandi@caisse-meridienne.example' },
    })
    expect(outside.ok ? null : 'fields' in outside && outside.fields).toEqual({
      'contact.email': 'outside_demo_mailbox',
    })
    const long = await inviteInstitutional(conn.db, sales, config, {
      newGroupName: 'G'.repeat(201),
      fundId: SCALE_UP_IV,
      amount: 0,
      contact: { ...contact('x'), name: 'N'.repeat(121), position: 'P'.repeat(121) },
      message: 'M'.repeat(1001),
    })
    expect(long.ok ? null : 'fields' in long && long.fields).toEqual({
      newGroupName: 'too_long',
      amount: 'invalid',
      'contact.name': 'too_long',
      'contact.position': 'too_long',
      message: 'too_long',
    })
    expect((await conn.db.select().from(t.subscription)).length).toBe(before)
  })

  it('opens the subscription, sends the start link, and lists it « Envoyée »', async () => {
    const sales = await as('staff-sales')
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: PLANETARY,
        amount: 500_000_000,
        contact: contact('q-odile'),
        message: 'Bonjour,',
      }),
    )
    expect(sent.subscription.status).toBe('invited')
    expect(sent.hasAccess).toBe(false)
    const row = await rowOf(sent.subscription.id)
    expect(row?.state).toBe('sent')
    expect(row?.invitation?.contact).toBe('Odile Ferrandi')
    expect(row?.invitation?.resentAt).toBeNull()
    // The person is now among Quercine's contacts, with no access yet.
    const quercine = (await read()).groups.find((g) => g.id === QUERCINE)
    const odile = quercine?.contacts.find((c) => c.name === 'Odile Ferrandi')
    expect(odile?.accessSince).toBeNull()
    expect(odile?.email).toBe('demo.mailbox+q-odile@example.test')
  })

  it('says when the contact already has an account', async () => {
    const [admin] = await conn.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, user('lp2-admin')))
    const sent = value(
      await inviteInstitutional(conn.db, await as('staff-sales'), config, {
        clientGroupId: QUERCINE,
        fundId: EPD_VIII,
        contact: { ...contact('x', 'Administrateur Quercine'), email: admin?.email as string },
      }),
    )
    expect(sent.hasAccess).toBe(true)
    expect((await rowOf(sent.subscription.id))?.invitation?.hasAccess).toBe(true)
  })
})

describe('« Nouveau groupe »', () => {
  it('refuses a name taken, without case or accents, and creates nothing', async () => {
    expect(groupKey('  GROUPE  quercine ')).toBe(groupKey('Groupe Quercine'))
    expect(groupKey('Fondation Valmère')).toBe(groupKey('fondation valmere'))
    const groups = (await conn.db.select().from(t.organisation)).length
    const refused = await inviteInstitutional(conn.db, await as('staff-sales'), config, {
      newGroupName: 'GROUPE QUËRCINE',
      fundId: SCALE_UP_IV,
      contact: contact('dup'),
    })
    expect(refused.ok ? null : 'fields' in refused && refused.fields).toEqual({
      newGroupName: 'taken',
    })
    expect((await conn.db.select().from(t.organisation)).length).toBe(groups)
  })

  it('creates the group at the sending, owned by its sales user, with no Salesforce account', async () => {
    const sent = value(
      await inviteInstitutional(conn.db, await as('staff-sales'), config, {
        newGroupName: 'Caisse Méridienne de Retraite',
        fundId: SCALE_UP_IV,
        contact: contact('meridienne'),
      }),
    )
    const [group] = await conn.db
      .select()
      .from(t.organisation)
      .where(eq(t.organisation.id, sent.groupId))
    expect(group?.kind).toBe('client_group')
    expect(group?.ownerUserId).toBe(user('staff-sales'))
    expect(group?.salesforceId).toBeNull()
    expect(sent.subscription.clientGroupId).toBe(sent.groupId)
    expect(sent.subscription.status).toBe('invited')
  })
})

describe('« Renvoyer », « Révoquer », « À inviter »', () => {
  it('sends again on the same row; a revocation closes the order, and « Inviter » opens another', async () => {
    const sales = await as('staff-sales')
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: SCALE_UP_IV,
        contact: contact('q-clarisse', 'Clarisse Hautbois'),
      }),
    )
    const first = (await rowOf(sent.subscription.id))?.invitation
    const again = value(await manage(conn.db, sales, config, first?.id as string, 'resend'))
    const resent = await rowOf(sent.subscription.id)
    expect(resent?.state).toBe('sent')
    expect(resent?.invitation?.id).toBe(again.id)
    expect(resent?.invitation?.resentAt).not.toBeNull()
    expect(resent?.invitation?.sentAt).toEqual(first?.sentAt)

    value(await manage(conn.db, sales, config, again.id, 'revoke'))
    const revoked = await rowOf(sent.subscription.id)
    expect(revoked?.state).toBe('revoked')
    expect(revoked?.invitation?.revokedBy).toBe('Grégoire Aubertin-Lesueur')
    // « Invitation révoquée »: the lifecycle's own exit, never a step back (PRD 00, 6.2).
    expect(await statusOf(sent.subscription.id)).toBe('cancelled')

    // « Vous pourrez inviter de nouveau »: a new order; the revoked row stays as it was.
    const back = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: SCALE_UP_IV,
        contact: contact('q-clarisse', 'Clarisse Hautbois'),
      }),
    )
    expect(back.subscription.id).not.toBe(sent.subscription.id)
    expect((await rowOf(back.subscription.id))?.state).toBe('sent')
    expect((await rowOf(sent.subscription.id))?.state).toBe('revoked')
  })

  it('lists a subscription with no link « À inviter », and « Inviter » sends on it', async () => {
    const sales = await as('staff-sales')
    const opened = value(
      await createInstitutional(conn.db, sales, { clientGroupId: QUERCINE, fundId: EPD_VIII }),
    )
    await conn.db
      .update(t.subscription)
      .set({ salesforceId: '006TEST000000BO23' })
      .where(eq(t.subscription.id, opened.id))
    const row = await rowOf(opened.id)
    expect(row?.state).toBe('to_invite')
    expect(row?.fromSalesforce).toBe(true)
    // Another fund than the row's is refused: « Inviter » sends on the row's own subscription.
    const wrong = await inviteInstitutional(conn.db, sales, config, {
      subscriptionId: opened.id,
      clientGroupId: QUERCINE,
      fundId: SCALE_UP_IV,
      contact: contact('q-armand', 'Armand Lestrade'),
    })
    expect(wrong.ok ? null : 'fields' in wrong && wrong.fields).toEqual({
      subscriptionId: 'not_to_invite',
    })
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        subscriptionId: opened.id,
        clientGroupId: QUERCINE,
        fundId: EPD_VIII,
        amount: 250_000_000,
        contact: contact('q-armand', 'Armand Lestrade'),
      }),
    )
    expect(sent.subscription.id).toBe(opened.id)
    expect(sent.subscription.amount).toBe(250_000_000)
    expect((await rowOf(opened.id))?.state).toBe('sent')
    const [line] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, opened.id),
          eq(t.timelineEvent.action, 'subscription.amount_set'),
        ),
      )
    expect(line?.after).toEqual({ amount: 250_000_000 })
  })
})

describe('another visitor’s (PRD 50, 6.2)', () => {
  it('hides the group a visitor created, and the person invited to it, from another', async () => {
    const A = '00000000-0000-4000-8000-0000000000a1'
    const B = '00000000-0000-4000-8000-0000000000b2'
    const sales = await as('staff-sales')
    const made = await withVisitor({ visitor: A, run: null, others: false }, async () =>
      value(
        await inviteInstitutional(conn.db, sales, config, {
          newGroupName: 'Fondation Vauquelin',
          fundId: PLANETARY,
          contact: contact('v-irene', 'Irène Castagnol'),
        }),
      ),
    )
    const [group] = await conn.db
      .select({ visitorId: t.organisation.visitorId })
      .from(t.organisation)
      .where(eq(t.organisation.id, made.groupId))
    expect(group?.visitorId).toBe(A)
    const seen = (visitor: string) =>
      withVisitor({ visitor, run: null, others: false }, () => read())
    const mine = await seen(A)
    expect(mine.groups.find((g) => g.id === made.groupId)?.contacts.map((c) => c.name)).toEqual([
      'Irène Castagnol',
    ])
    const theirs = await seen(B)
    expect(theirs.groups.some((g) => g.id === made.groupId)).toBe(false)
    expect(theirs.rows.some((r) => r.subscriptionId === made.subscription.id)).toBe(false)
    // The same name is free for the other visitor: they do not see the first.
    const again = await withVisitor({ visitor: B, run: null, others: false }, async () =>
      inviteInstitutional(conn.db, sales, config, {
        newGroupName: 'Fondation Vauquelin',
        fundId: PLANETARY,
        contact: contact('v-irene', 'Irène Castagnol'),
      }),
    )
    expect(again.ok).toBe(true)
  })

  it('offers no person outside the demo mailbox: no link may go there', async () => {
    await conn.db.insert(t.invitation).values({
      kind: 'colleague_by_team_admin',
      email: 'someone@elsewhere.test',
      tokenHash: 'bo23-outside',
      invitedBy: user('lp2-admin'),
      clientGroupId: QUERCINE,
      payload: { name: 'Personne Ailleurs' },
      expiresAt: new Date('2027-01-01'),
    })
    const quercine = (await read()).groups.find((g) => g.id === QUERCINE)
    expect(quercine?.contacts.some((c) => c.name === 'Personne Ailleurs')).toBe(false)
  })

  it('lists no « À inviter » row that is not a Salesforce opportunity’s', async () => {
    const sales = await as('staff-sales')
    const opened = value(
      await createInstitutional(conn.db, sales, { clientGroupId: QUERCINE, fundId: PLANETARY }),
    )
    expect(await rowOf(opened.id)).toBeUndefined()
  })
})

describe('the rows and the people, as they stand', () => {
  it('offers no one whose right was ended or has not begun', async () => {
    const [ended, coming] = await conn.db
      .insert(t.appUser)
      .values([
        {
          email: 'demo.mailbox+q-ended@example.test',
          audience: 'investor',
          displayName: 'Lucien Ended',
        },
        {
          email: 'demo.mailbox+q-coming@example.test',
          audience: 'investor',
          displayName: 'Maëlle Coming',
        },
      ])
      .returning()
    await conn.db.insert(t.accessGrant).values([
      {
        userId: ended?.id as string,
        scope: 'client_group',
        clientGroupId: QUERCINE,
        role: 'preparer',
        startsAt: new Date('2026-01-01'),
        revokedAt: new Date('2026-02-01'),
      },
      {
        userId: coming?.id as string,
        scope: 'client_group',
        clientGroupId: QUERCINE,
        role: 'preparer',
        startsAt: new Date('2030-01-01'),
      },
    ])
    const names = (await read()).groups.find((g) => g.id === QUERCINE)?.contacts.map((c) => c.name)
    expect(names?.includes('Lucien Ended')).toBe(false)
    expect(names?.includes('Maëlle Coming')).toBe(false)
  })

  it('says « Expirée » once the link is past its date, and « Renvoyer » is the way on', async () => {
    const sales = await as('staff-sales')
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: PLANETARY,
        contact: contact('q-expired', 'Basile Expiré'),
      }),
    )
    await conn.db
      .update(t.invitation)
      .set({ expiresAt: new Date('2026-01-02') })
      .where(eq(t.invitation.subscriptionId, sent.subscription.id))
    expect((await rowOf(sent.subscription.id))?.state).toBe('expired')
  })

  it('leaves the order as it was when the LP team revokes the link itself', async () => {
    const sales = await as('staff-sales')
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: EPD_VIII,
        contact: contact('q-team', 'Rose Équipe'),
      }),
    )
    const link = (await rowOf(sent.subscription.id))?.invitation?.id as string
    const team = await as('lp2-admin', 'investor')
    value(await manage(conn.db, team, config, link, 'revoke'))
    expect(await statusOf(sent.subscription.id)).toBe('invited')
  })

  it('neither lists nor takes up another visitor’s order « À inviter »', async () => {
    const A = '00000000-0000-4000-8000-0000000000c3'
    const B = '00000000-0000-4000-8000-0000000000d4'
    const sales = await as('staff-sales')
    const opened = value(
      await createInstitutional(conn.db, sales, { clientGroupId: QUERCINE, fundId: PLANETARY }),
    )
    await conn.db
      .update(t.subscription)
      .set({ salesforceId: '006TEST00000VISIT', visitorId: A })
      .where(eq(t.subscription.id, opened.id))
    const asB = <T>(fn: () => Promise<T>) =>
      withVisitor({ visitor: B, run: null, others: false }, fn)
    expect(await asB(() => rowOf(opened.id))).toBeUndefined()
    const sent = await asB(async () =>
      value(
        await inviteInstitutional(conn.db, sales, config, {
          clientGroupId: QUERCINE,
          fundId: PLANETARY,
          contact: contact('q-visit', 'Hector Visiteur'),
        }),
      ),
    )
    expect(sent.subscription.id).not.toBe(opened.id)
    expect(await statusOf(opened.id)).toBe('initiated')
  })
})

describe('what a revocation touches', () => {
  it('cancels nothing when another staff role than sales revokes the start link', async () => {
    const sales = await as('staff-sales')
    const sent = value(
      await inviteInstitutional(conn.db, sales, config, {
        clientGroupId: QUERCINE,
        fundId: SCALE_UP_IV,
        contact: contact('q-other', 'Agathe Autre'),
      }),
    )
    const link = (await rowOf(sent.subscription.id))?.invitation?.id as string
    value(await manage(conn.db, await as('staff-admin'), config, link, 'revoke'))
    expect(await statusOf(sent.subscription.id)).toBe('invited')
  })

  it('offers another visitor’s account to no one else, on a seed group', async () => {
    const A = '00000000-0000-4000-8000-0000000000e5'
    const [person] = await conn.db
      .insert(t.appUser)
      .values({
        email: 'demo.mailbox+q-visitor-account@example.test',
        audience: 'investor',
        displayName: 'Compte Du Visiteur',
        visitorId: A,
      })
      .returning()
    await conn.db.insert(t.accessGrant).values({
      userId: person?.id as string,
      scope: 'client_group',
      clientGroupId: QUERCINE,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const names = async (visitor: string) =>
      (await withVisitor({ visitor, run: null, others: false }, () => read())).groups
        .find((g) => g.id === QUERCINE)
        ?.contacts.map((c) => c.name)
    expect((await names(A))?.includes('Compte Du Visiteur')).toBe(true)
    expect(
      (await names('00000000-0000-4000-8000-0000000000f6'))?.includes('Compte Du Visiteur'),
    ).toBe(false)
  })

  it('offers no one invited to the whole group: the invitation carries no visitor', async () => {
    await conn.db.insert(t.invitation).values({
      kind: 'colleague_by_team_admin',
      email: 'demo.mailbox+q-group@example.test',
      tokenHash: 'bo23-group-wide',
      invitedBy: user('lp2-admin'),
      clientGroupId: QUERCINE,
      payload: { name: 'Colleague Du Groupe' },
      expiresAt: new Date('2027-01-01'),
    })
    const quercine = (await read()).groups.find((g) => g.id === QUERCINE)
    expect(quercine?.contacts.some((c) => c.name === 'Colleague Du Groupe')).toBe(false)
  })
})

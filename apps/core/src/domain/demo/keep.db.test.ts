import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unseal } from '../auth/secrets'
import { requestCode, verifyCode } from '../auth/signIn'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { createClient } from '../invitations/service'
import { verifyRegister } from '../register/chain'
import { reset } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { type Kit, openKit, TEST_SECRET, value } from '../test-kit'
import { restoreCheckpoint } from './checkpoints'
import { previewReset } from './countdown'
import { realAccounts } from './keep'

/**
 * The soft reset (« Remise à zéro de la démo », owner, 15 December 2026): it keeps the accounts
 * real people created at their own address, with what is theirs, and restores everything else.
 */
const MAILBOX = 'demo.mailbox@example.test'
const CONFIG = {
  secret: 's'.repeat(40),
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  mailbox: MAILBOX,
}
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** INV-05 then INV-02: the account is born as its code is used. */
async function signUp(email: string) {
  return withVisitor({ visitor: randomUUID(), run: null, others: false }, async () => {
    await requestCode(kit.db, CONFIG, {
      audience: 'investor',
      email,
      ip: '203.0.113.41',
      signUp: { firstNames: 'Léa', lastName: 'Exemple', phone: '+33639981234', consent: true },
    })
    const [sent] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, email.toLowerCase()))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { code } = unseal(CONFIG.secret, sent?.params.sealed as string)
    const opened = await verifyCode(kit.db, CONFIG, {
      audience: 'investor',
      email,
      code: code ?? '',
    })
    if (opened.status !== 'opened') throw new Error(`no account for ${email}`)
    return opened.userId
  })
}

const holderOf = async (userId: string) => {
  const [grant] = await kit.db
    .select({ holderId: t.accessGrant.holderId })
    .from(t.accessGrant)
    .where(and(eq(t.accessGrant.userId, userId), eq(t.accessGrant.scope, 'holder')))
  return grant?.holderId as string
}

const users = async (ids: string[]) =>
  (await kit.db.select({ id: t.appUser.id }).from(t.appUser).where(inArray(t.appUser.id, ids)))
    .map((u) => u.id)
    .sort()

describe('the soft reset', () => {
  it('keeps the real accounts and theirs, and restores the rest', async () => {
    const real = await signUp('lea.reelle@example.org')
    const alias = await signUp('demo.mailbox+essai@example.test')
    expect(await realAccounts(kit.db, MAILBOX)).toEqual([real])

    // The real account's own order, as its owner starts it.
    const holder = await holderOf(real)
    const draft = value(
      await createDraft(kit.db, await kit.as(real, 'investor'), {
        holderId: holder,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      }),
    )
    // A client an adviser of the demo made: the demo's.
    const made = value(
      await createClient(
        kit.db,
        await kit.adviser(),
        {
          secret: 'a'.repeat(64),
          investorUrl: 'https://investor.invalid',
          partnerUrl: 'https://partner.invalid',
          mailbox: MAILBOX,
        },
        {
          entryMode: 'type',
          civility: 'mr',
          firstNames: 'Paul',
          lastName: 'Exemple',
          email: 'demo.mailbox+paul@example.test',
          mobilePhone: '+33639981235',
        } as never,
      ),
    )
    // Files made in the demo, the alias's sign-up and Paul's: the reset erases them, the
    // confirmation counts them (the real account's is kept).
    const preview = async () =>
      value(
        await previewReset(
          kit.db,
          {
            w: await kit.as(seedId('user', 'staff-admin'), 'backoffice'),
            visitor: null,
            ip: '203.0.113.8',
            now: new Date(),
          },
          'demo',
          { DEMO_MAILBOX: MAILBOX, AUTH_SECRET: TEST_SECRET },
        ),
      ).demoFiles
    expect(await preview()).toBe(2)
    // A NAV of the house edited (BO-62): shared state, restored whoever saw it.
    const [nav] = await kit.db.select().from(t.nav).limit(1)
    await kit.db
      .update(t.nav)
      .set({ value: '1.000000' })
      .where(eq(t.nav.id, nav?.id as string))
    const timeline = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, real))

    const keep: {
      mailbox: string
      accounts: readonly string[]
      stats?: { kept: number; dropped: number }
    } = {
      mailbox: MAILBOX,
      accounts: [],
    }
    await reset(kit.db, { DEMO_MAILBOX: MAILBOX }, undefined, keep)

    expect(await users([real, alias])).toEqual([real])
    expect(await holderOf(real)).toBe(holder)
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.id, (draft as { id: string }).id))
    expect(order?.id).toBe((draft as { id: string }).id)
    // Its sessions are its rows: it stays signed in.
    const sessions = await kit.db.select().from(t.session).where(eq(t.session.userId, real))
    expect(sessions.length > 0).toBe(true)
    // Its timeline, chained again after the seed, in its order.
    const after = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, real))
    expect(after.map((e) => e.id).sort()).toEqual(timeline.map((e) => e.id).sort())
    expect((await verifyRegister(kit.db)).broken).toBe(null)
    // The demo's client is gone; the NAV is the seed's again.
    const gone = await kit.db.select().from(t.holder).where(eq(t.holder.id, made.holderId))
    expect(gone.length).toBe(0)
    const [restored] = await kit.db
      .select()
      .from(t.nav)
      .where(eq(t.nav.id, nav?.id as string))
    expect(restored?.value).toBe(nav?.value)
    expect(keep.accounts).toEqual([real])
    expect(keep.stats?.dropped).toBe(0)
    const [{ n }] = (
      await kit.db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM app.user WHERE id = ${alias}`,
      )
    ).rows as [{ n: number }]
    expect(n).toBe(0)
  })

  it('keeps a bare sign-up whole: its holder, file, party and their timeline', async () => {
    const real = await signUp('nina.reelle@example.org')
    const holder = await holderOf(real)
    const count = async () => {
      const one = async (q: ReturnType<typeof sql>) =>
        ((await kit.db.execute<{ n: number }>(q)).rows[0] as { n: number }).n
      return {
        holders: await one(sql`SELECT count(*)::int AS n FROM app.holder WHERE id = ${holder}`),
        files: await one(
          sql`SELECT count(*)::int AS n FROM app.investor_file WHERE holder_id = ${holder}`,
        ),
        parties: await one(
          sql`SELECT count(*)::int AS n FROM app.holder_party WHERE holder_id = ${holder}`,
        ),
        persons: await one(
          sql`SELECT count(*)::int AS n FROM app.person p JOIN app.user u ON u.person_id = p.id WHERE u.id = ${real}`,
        ),
        events: await one(
          sql`SELECT count(*)::int AS n FROM app.timeline_event WHERE subject_id = ${holder}`,
        ),
      }
    }
    const before = await count()
    expect(before).toEqual({ holders: 1, files: 1, parties: 1, persons: 1, events: 1 })
    await reset(kit.db, { DEMO_MAILBOX: MAILBOX }, undefined, { mailbox: MAILBOX, accounts: [] })
    expect(await count()).toEqual(before)
    expect((await verifyRegister(kit.db)).broken).toBe(null)
  })

  it('restores a demo holder a real account was granted: only a real account’s own is kept', async () => {
    // An LP team's administrator may invite a colleague at an outside address (INV-72): that
    // account holds a grant on the demo holder, which stays the demo's.
    const real = await signUp('omar.invite@example.org')
    const demo = await holderOf(seedId('user', 'client-1'))
    await kit.db.insert(t.accessGrant).values({
      userId: real,
      scope: 'holder',
      holderId: demo,
      role: 'signatory',
      startsAt: new Date(Date.now() - 60_000),
    })
    // The demo client's own order on it: the demo's, erased.
    const draft = value(
      await createDraft(kit.db, await kit.as(seedId('user', 'client-1'), 'investor'), {
        holderId: demo,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
      }),
    )
    await reset(kit.db, { DEMO_MAILBOX: MAILBOX }, undefined, { mailbox: MAILBOX, accounts: [] })
    const left = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.id, draft.id))
    expect(left).toEqual([])
    expect(await users([real])).toEqual([real])
    expect((await verifyRegister(kit.db)).broken).toBe(null)
  })

  it('keeps a real account and its e-mails through a checkpoint', async () => {
    const real = await signUp('oscar.reel@example.org')
    const mails = async () =>
      (
        await kit.db
          .select({ id: t.outboxMessage.id })
          .from(t.outboxMessage)
          .where(eq(t.outboxMessage.recipientUserId, real))
      ).length
    // A sign-in code to its own address: an e-mail of the account.
    await withVisitor({ visitor: randomUUID(), run: null, others: false }, () =>
      requestCode(kit.db, CONFIG, {
        audience: 'investor',
        email: 'oscar.reel@example.org',
        ip: '203.0.113.42',
      }),
    )
    const sent = await mails()
    expect(sent > 0).toBe(true)
    value(
      await restoreCheckpoint(
        kit.db,
        await kit.as(seedId('user', 'staff-admin'), 'backoffice'),
        'retail_to_check',
        { confirm: 'retail_to_check' },
        { DEMO_MAILBOX: MAILBOX, AUTH_SECRET: TEST_SECRET },
        kit.storage,
      ),
    )
    expect(await users([real])).toEqual([real])
    expect(await mails()).toBe(sent)
  })

  it('says which account is real, and how many people the full reset would sign out of one', async () => {
    const env = { DEMO_MAILBOX: MAILBOX, AUTH_SECRET: TEST_SECRET }
    const asker = async () => {
      const now = new Date()
      return {
        w: await kit.as(seedId('user', 'staff-admin'), 'backoffice', now),
        visitor: null,
        ip: '203.0.113.8',
        now,
      }
    }
    const onAccount = async (gesture: string) =>
      value(await previewReset(kit.db, await asker(), gesture, env)).active.onAccount
    const before = await onAccount('full')
    const files = async () =>
      value(await previewReset(kit.db, await asker(), 'demo', env)).demoFiles
    const made = await files()
    const real = await signUp('jules.reel@example.org')
    // A real account's file is not one the reset erases.
    expect(await files()).toBe(made)
    // `me` asks for its own account only (the portals' message: kept, or erased).
    expect(await realAccounts(kit.db, MAILBOX, real)).toEqual([real])
    expect(await realAccounts(kit.db, MAILBOX, seedId('user', 'client-1'))).toEqual([])
    // The sign-up opened a session on the real account: the full reset ends it, the soft one not.
    expect(await onAccount('full')).toBe(before + 1)
    expect(await onAccount('demo')).toBe(0)
  })
})

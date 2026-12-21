import { and, desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unseal } from '../auth/secrets'
import { inboxKey } from '../auth/signIn'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { outsideVerdict } from '../outbox/outside'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { NOTICES, notify } from '../write'
import { preferenceOf } from './categories'
import { confirmEmailChange, requestEmailChange } from './email-change'
import {
  getNotificationPreferences,
  getPreferences,
  setNotificationPreference,
  setPreferences,
} from './preferences'
import { APP_MARKER, listSessions, signOutOthers, signOutSession } from './sessions'

/**
 * The account's own settings (INV-100, INV-103; D1 v219): its open sessions, its preferences,
 * the notifications it switched off, and a new sign-in address confirmed by a code.
 */
let kit: Kit
const MAILBOX = 'demo.mailbox@example.test'
const config = { secret: TEST_SECRET, mailbox: MAILBOX }
const LAPTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15'
const PHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${APP_MARKER}/1.0`

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const openSession = async (
  userId: string,
  values: Partial<typeof t.session.$inferInsert> = {},
): Promise<string> => {
  const now = new Date()
  const [row] = await kit.db
    .insert(t.session)
    .values({
      userId,
      audience: 'investor',
      tokenHash: crypto.randomUUID(),
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + 3_600_000),
      createdAt: now,
      ...values,
    })
    .returning({ id: t.session.id })
  return row?.id as string
}

/** The client's writer, as read from one of her sessions. */
const from = async (sessionId: string, now?: Date) => {
  const w = await kit.as(PEOPLE.client, 'investor', now)
  return { ...w, rights: { ...w.rights, sessionId } }
}

/** Marks an account born of the direct sign-up, as `insertInvestorAccount` does. */
const bornOfSignUp = (userId: string) =>
  kit.db.insert(t.timelineEvent).values({
    subjectType: 'user',
    subjectId: userId,
    actorUserId: userId,
    source: 'in_app',
    action: 'auth.account_created',
    after: { by: 'sign_up' },
    visibleToClient: 'no',
    occurredAt: new Date(),
  })

/** An investor persona of the seed, opened by any visitor: a demo profile. */
const PERSONA = seedId('user', 'lp2-signatory-1')

describe('the open sessions (« Appareils connectés »)', () => {
  it('shows a demo profile its own session only, and never ends another visitor’s', async () => {
    const mine = await openSession(PERSONA, { userAgent: LAPTOP })
    const visitor = await openSession(PERSONA, { userAgent: PHONE })
    const w0 = await kit.as(PERSONA, 'investor')
    const w = { ...w0, rights: { ...w0.rights, sessionId: mine } }
    expect(await listSessions(kit.db, w)).toMatchObject({
      demoProfile: true,
      sessions: [{ id: mine, current: true }],
    })
    expect((await listSessions(kit.db, w)).sessions).toHaveLength(1)
    expect(refusal(await signOutSession(kit.db, w, visitor))).toEqual({ ok: false, status: 404 })
    expect(refusal(await signOutOthers(kit.db, w))).toMatchObject({
      status: 409,
      current: 'demo_profile',
    })
    const [kept] = await kit.db
      .select({ revokedAt: t.session.revokedAt })
      .from(t.session)
      .where(eq(t.session.id, visitor))
    expect(kept?.revokedAt).toBe(null)
    expect(value(await signOutSession(kit.db, w, mine))).toEqual({ id: mine })
  })

  it('takes an account born of an invitation as its holder’s own, a profile of the picker never', async () => {
    const INVITED = seedId('user', 'lp3-contact')
    const born = (userId: string) =>
      kit.db.insert(t.timelineEvent).values({
        subjectType: 'user',
        subjectId: userId,
        actorUserId: userId,
        source: 'in_app',
        action: 'auth.account_created',
        after: { by: 'invitation' },
        visibleToClient: 'no',
        occurredAt: new Date(),
      })
    expect((await listSessions(kit.db, await kit.as(INVITED, 'investor'))).demoProfile).toBe(true)
    await born(INVITED)
    const invited = await kit.as(INVITED, 'investor')
    expect((await listSessions(kit.db, invited)).demoProfile).toBe(false)
    expect(value(await signOutOthers(kit.db, invited))).toEqual({ signedOut: 0 })
    // The seed's story records a picker profile's invitation (Groupe Montclar's contact): still
    // a profile any visitor opens.
    const PICKER = seedId('user', 'lp2-admin')
    await born(PICKER)
    const picker = await kit.as(PICKER, 'investor')
    expect(value(await getPreferences(kit.db, picker)).demoProfile).toBe(true)
    expect(refusal(await signOutOthers(kit.db, picker))).toMatchObject({
      status: 409,
      current: 'demo_profile',
    })
  })

  it('lists a created account’s live ones, the caller marked; signs out one, then the others', async () => {
    await bornOfSignUp(PEOPLE.client)
    const now = Date.now()
    const [iphone] = await kit.db
      .insert(t.device)
      .values({ userId: PEOPLE.client, platform: 'ios', biometricsEnabled: false })
      .returning({ id: t.device.id })
    // Another device of the account with Face ID on says nothing of this one.
    await kit.db
      .insert(t.device)
      .values({ userId: PEOPLE.client, platform: 'ios', biometricsEnabled: true })
    const laptop = await openSession(PEOPLE.client, {
      userAgent: LAPTOP,
      createdAt: new Date(now - 86_400_000),
    })
    const phone = await openSession(PEOPLE.client, {
      userAgent: PHONE,
      deviceId: iphone?.id,
      // Idle past the web's thirty minutes: the app's days keep it live, listed, ended (#441).
      lastSeenAt: new Date(now - 90 * 60_000),
    })
    const tablet = await openSession(PEOPLE.client, {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',
      lastSeenAt: new Date(now - 120_000),
    })
    // Not listed: revoked, past its end, idle, or another person's.
    await openSession(PEOPLE.client, { revokedAt: new Date() })
    await openSession(PEOPLE.client, { expiresAt: new Date(now - 1000) })
    await openSession(PEOPLE.client, { lastSeenAt: new Date(now - 2 * 3_600_000) })
    const other = await openSession(seedId('user', 'lp2-admin'))

    const w = await from(laptop)
    const { sessions, demoProfile } = await listSessions(kit.db, w)
    expect(demoProfile).toBe(false)
    expect(sessions.map((s) => s.id)).toEqual([laptop, tablet, phone])
    expect(sessions[0]).toMatchObject({
      kind: 'web',
      device: 'Mac',
      city: null,
      current: true,
      biometrics: null,
    })
    expect(sessions[2]).toMatchObject({ kind: 'app', device: 'iPhone', current: false })
    expect(sessions[2]?.biometrics).toBe(false)
    expect(sessions[1]).toMatchObject({ kind: 'web', device: 'iPad', current: false })
    // « Face ID sur cet iPhone »: the flag of the session's own device, while it is live.
    await kit.db
      .update(t.device)
      .set({ biometricsEnabled: true })
      .where(eq(t.device.id, iphone?.id as string))
    expect((await listSessions(kit.db, w)).sessions[2]?.biometrics).toBe(true)
    await kit.db
      .update(t.device)
      .set({ revokedAt: new Date() })
      .where(eq(t.device.id, iphone?.id as string))
    // Its session ends with its device (#441): no longer listed. The device back, for what follows.
    expect((await listSessions(kit.db, w)).sessions.map((s) => s.id)).toEqual([laptop, tablet])
    await kit.db
      .update(t.device)
      .set({ revokedAt: null, biometricsEnabled: false })
      .where(eq(t.device.id, iphone?.id as string))

    expect(refusal(await signOutSession(kit.db, w, other))).toEqual({ ok: false, status: 404 })
    expect(value(await signOutSession(kit.db, w, tablet))).toEqual({ id: tablet })
    expect(refusal(await signOutSession(kit.db, w, tablet))).toEqual({ ok: false, status: 404 })
    // « Déconnecter les autres » reaches the phone, idle for the web but live for the app.
    expect(value(await signOutOthers(kit.db, w))).toEqual({ signedOut: 1 })
    expect((await listSessions(kit.db, w)).sessions.map((s) => s.id)).toEqual([laptop])
    const [kept] = await kit.db
      .select({ revokedAt: t.session.revokedAt })
      .from(t.session)
      .where(eq(t.session.id, other))
    expect(kept?.revokedAt).toBe(null)
    const closed = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, PEOPLE.client),
          eq(t.timelineEvent.action, 'auth.session_closed'),
        ),
      )
    expect(closed.map((c) => (c.after as { sessionId: string }).sessionId).sort()).toEqual(
      [phone, tablet].sort(),
    )
    expect(closed.every((c) => c.visible === 'no')).toBe(true)
  })

  it('ends with « Déconnecter les autres » the phones of idle sessions too, which still hear pushes', async () => {
    await bornOfSignUp(PEOPLE.client)
    const now = Date.now()
    const device = async () =>
      (
        await kit.db
          .insert(t.device)
          .values({
            userId: PEOPLE.client,
            platform: 'ios',
            biometricsEnabled: true,
            pushToken: `ExponentPushToken[idle${crypto.randomUUID().slice(0, 12)}]`,
          })
          .returning({ id: t.device.id })
      )[0]?.id as string
    const [live, idle, mine] = [await device(), await device(), await device()]
    await openSession(PEOPLE.client, { userAgent: PHONE, deviceId: live })
    await openSession(PEOPLE.client, {
      userAgent: PHONE,
      deviceId: idle,
      lastSeenAt: new Date(now - 2 * 3_600_000),
    })
    const caller = await openSession(PEOPLE.client, { userAgent: PHONE, deviceId: mine })
    value(await signOutOthers(kit.db, await from(caller)))
    const rows = await kit.db
      .select({ id: t.device.id, revokedAt: t.device.revokedAt, token: t.device.pushToken })
      .from(t.device)
      .where(
        sql`${t.device.id} in (${sql.join(
          [live, idle, mine].map((d) => sql`${d}::uuid`),
          sql`, `,
        )})`,
      )
    const state = Object.fromEntries(
      rows.map((r) => [r.id, [r.revokedAt !== null, r.token === null]]),
    )
    expect([state[live], state[idle], state[mine]]).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ])
  })
})

describe('the preferences kept on the account', () => {
  it('reads the defaults, changes one or more, and refuses anything else', async () => {
    const w = await kit.client()
    expect(value(await getPreferences(kit.db, w))).toEqual({
      locale: 'fr',
      appearance: 'auto',
      detailedPortfolio: false,
      demoProfile: false,
    })
    expect(value(await getPreferences(kit.db, await kit.as(PERSONA, 'investor')))).toMatchObject({
      demoProfile: true,
    })
    expect(
      value(await setPreferences(kit.db, w, { appearance: 'dark', detailedPortfolio: true })),
    ).toEqual({
      locale: 'fr',
      appearance: 'dark',
      detailedPortfolio: true,
    })
    expect(value(await getPreferences(kit.db, w))).toMatchObject({ appearance: 'dark' })
    expect(refusal(await setPreferences(kit.db, w, { appearance: 'blue' }))).toMatchObject({
      status: 400,
      fields: { appearance: 'light_dark_or_auto' },
    })
    expect(refusal(await setPreferences(kit.db, w, { colour: 'navy' }))).toMatchObject({
      status: 400,
      fields: { colour: 'unknown' },
    })
    expect(refusal(await setPreferences(kit.db, w, {}))).toMatchObject({ status: 400 })
    expect(
      refusal(
        await setPreferences(
          kit.db,
          { ...w, onBehalfOfHolderId: CLIENT_HOLDER },
          {
            locale: 'en',
          },
        ),
      ),
    ).toEqual({ ok: false, status: 403, error: 'forbidden' })
    // Another account is untouched.
    expect(value(await getPreferences(kit.db, await kit.adviser()))).toMatchObject({
      appearance: 'auto',
    })
  })
})

describe('the notifications switched off', () => {
  it('reads every category on, switches one off, never security', async () => {
    const w = await kit.client()
    const table = value(await getNotificationPreferences(kit.db, w))
    expect(table.categories.map((c) => c.category)).toEqual([
      'team_requests',
      'subscriptions',
      'documents',
      'calendar',
      'redemptions',
      'reminders',
      'security',
    ])
    expect(table.categories.every((c) => c.email && c.push)).toBe(true)
    expect(table.categories.filter((c) => c.locked).map((c) => c.category)).toEqual(['security'])
    const off = value(
      await setNotificationPreference(kit.db, w, {
        category: 'documents',
        channel: 'email',
        enabled: false,
      }),
    )
    expect(off.categories.find((c) => c.category === 'documents')).toEqual({
      category: 'documents',
      email: false,
      push: true,
      locked: false,
    })
    expect(
      refusal(
        await setNotificationPreference(kit.db, w, {
          category: 'security',
          channel: 'email',
          enabled: false,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { category: 'locked' } })
    expect(refusal(await getNotificationPreferences(kit.db, await kit.adviser()))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(
        await setNotificationPreference(kit.db, await kit.adviser(), {
          category: 'documents',
          channel: 'email',
          enabled: false,
        }),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('sends no e-mail of a category switched off, and still the in-app notice', async () => {
    const mails = async () =>
      kit.db
        .select({ template: t.outboxMessage.template })
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.recipientUserId, PEOPLE.client),
            eq(t.outboxMessage.channel, 'email'),
          ),
        )
        .orderBy(desc(t.outboxMessage.createdAt))
    const notices = async (code: string) =>
      (
        await kit.db
          .select({ id: t.notification.id })
          .from(t.notification)
          .where(
            and(eq(t.notification.recipientUserId, PEOPLE.client), eq(t.notification.code, code)),
          )
      ).length
    const before = (await mails()).length
    const middle = await kit.middle()
    const send = (code: 'N10' | 'N9') =>
      kit.db.transaction((tx) =>
        notify(tx, middle, [PEOPLE.client], {
          code,
          subjectType: 'holder',
          subjectId: seedId('holder', 'client-1'),
          target: '/documents',
        }),
      )
    // « Nouveaux documents » is off by e-mail (the test above): N10 is a document notice.
    await send('N10')
    expect((await mails()).length).toBe(before)
    expect(await notices('N10')).toBe(1)
    // « Vos souscriptions » is on: N9 leaves by e-mail.
    await send('N9')
    expect((await mails()).length).toBe(before + 1)
  })

  it('sends no push of a category switched off on the phone', async () => {
    const [phone] = await kit.db
      .insert(t.device)
      .values({ userId: PEOPLE.client, platform: 'ios', pushToken: 'token-de-test' })
      .returning({ id: t.device.id })
    const pushes = async (code: string) =>
      (
        await kit.db
          .select({ id: t.outboxMessage.id })
          .from(t.outboxMessage)
          .where(
            and(
              eq(t.outboxMessage.recipientAddress, phone?.id as string),
              eq(t.outboxMessage.template, `push.${code}`),
            ),
          )
      ).length
    const w = await kit.client()
    value(
      await setNotificationPreference(kit.db, w, {
        category: 'subscriptions',
        channel: 'push',
        enabled: false,
      }),
    )
    const middle = await kit.middle()
    for (const code of ['N9', 'N10'] as const) {
      await kit.db.transaction((tx) =>
        notify(tx, middle, [PEOPLE.client], {
          code,
          subjectType: 'holder',
          subjectId: seedId('holder', 'client-1'),
          target: '/documents',
        }),
      )
    }
    // « Vos souscriptions » is off on the phone; « Nouveaux documents » only by e-mail.
    expect(await pushes('N9')).toBe(0)
    expect(await pushes('N10')).toBe(1)
  })

  it('governs every category a notice may have, by one switch', () => {
    const categories = new Set(Object.values(NOTICES).map((n) => n.category))
    expect([...categories].filter((c) => preferenceOf(c) === null)).toEqual([])
  })
})

describe('a new sign-in address (« Changer d’e-mail »)', () => {
  const NEW = 'camille.nouvelle@exemple.test'

  it('is refused to a demo profile, whose address is the demo mailbox’s', async () => {
    expect(
      refusal(
        await requestEmailChange(kit.db, await kit.as(PERSONA, 'investor'), { email: NEW }, config),
      ),
    ).toMatchObject({ status: 409, current: 'demo_profile' })
  })

  it('sends a code to the new address of a created account, which confirms it', async () => {
    // The client was marked born of the direct sign-up by the sessions' test.
    const w = await kit.client()
    const [lp] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, seedId('user', 'lp2-admin')))
    expect(
      refusal(await requestEmailChange(kit.db, w, { email: lp?.email }, config)),
    ).toMatchObject({ status: 409, current: 'email_taken' })
    expect(
      refusal(await requestEmailChange(kit.db, w, { email: 'pas-une-adresse' }, config)),
    ).toMatchObject({ status: 400, fields: { email: 'invalid' } })

    const asked = value(await requestEmailChange(kit.db, w, { email: NEW }, config))
    expect(asked.to).toBe('c•••@exemple.test')
    const [row] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, NEW))
    expect(row).toMatchObject({ template: 'signature-code', recipientUserId: PEOPLE.client })
    expect(row?.params.mode).toBe('email_change')
    expect(JSON.stringify(row?.params).includes(asked.code)).toBe(false)
    expect(unseal(TEST_SECRET, row?.params.sealed as string)).toEqual({ code: asked.code })
    // It may leave the demo mailbox: the account was created, and asked for this address.
    expect(await outsideVerdict(kit.db, row as never, MAILBOX)).toBe('allowed')
    expect(
      await outsideVerdict(
        kit.db,
        { ...(row as object), recipientAddress: 'autre@exemple.test' } as never,
        MAILBOX,
      ),
    ).toBe('not_a_created_account')

    const wrong = asked.code === '000000' ? '111111' : '000000'
    expect(refusal(await confirmEmailChange(kit.db, w, { code: wrong }, config))).toMatchObject({
      status: 400,
      fields: { code: 'invalid' },
    })
    expect(value(await confirmEmailChange(kit.db, w, { code: asked.code }, config))).toEqual({
      email: NEW,
    })
    const [user] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    expect(user?.email).toBe(NEW)
    // Spent: the same code twice changes nothing more.
    expect(
      refusal(await confirmEmailChange(kit.db, w, { code: asked.code }, config)),
    ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
  })

  it('spends a code after three wrong tries, and bounds the asks to three an hour', async () => {
    const w = await kit.client()
    const asked = value(
      await requestEmailChange(kit.db, w, { email: 'camille.trois@exemple.test' }, config),
    )
    const wrong = asked.code === '000000' ? '111111' : '000000'
    const tries = []
    for (let i = 0; i < 3; i++)
      tries.push(refusal(await confirmEmailChange(kit.db, w, { code: wrong }, config)))
    expect(tries.map((r) => (r as { fields?: { code: string } }).fields?.code)).toEqual([
      'invalid',
      'invalid',
      'attempts',
    ])
    expect(
      refusal(await confirmEmailChange(kit.db, w, { code: asked.code }, config)),
    ).toMatchObject({ fields: { code: 'attempts' } })
    // Three asks an hour, those of the test before included: the fourth is refused.
    const [asked3] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.emailChange)
      .where(eq(t.emailChange.userId, PEOPLE.client))
    for (let n = asked3?.n ?? 0; n < 3; n++) {
      value(await requestEmailChange(kit.db, w, { email: `camille.${n}@exemple.test` }, config))
    }
    expect(
      refusal(await requestEmailChange(kit.db, w, { email: 'camille.cinq@exemple.test' }, config)),
    ).toEqual({ ok: false, status: 429, error: 'too_many_requests' })
  })

  // Each test below asks at its own hour, after the three asks of the hour above.
  const at = (hours: number, ms = 0) => new Date(Date.now() + hours * 3_600_000 + ms)

  it('refuses an outside address that is not plain, and any above the day’s cap', async () => {
    const w = await kit.as(PEOPLE.client, 'investor', at(3))
    expect(
      refusal(await requestEmailChange(kit.db, w, { email: 'a,b@exemple.test' }, config)),
    ).toMatchObject({ status: 400, fields: { email: 'invalid' } })
    await setLimit(kit.db, 'demo.outside_emails_per_day', 0)
    expect(
      refusal(await requestEmailChange(kit.db, w, { email: 'camille.cap@exemple.test' }, config)),
    ).toEqual({ ok: false, status: 429, error: 'daily_cap', feature: 'outside_emails' })
    await setLimit(kit.db, 'demo.outside_emails_per_day', null)
  })

  it('reads only the latest code, for ten minutes, and refuses the same address', async () => {
    const w = await kit.as(PEOPLE.client, 'investor', at(6))
    expect(refusal(await requestEmailChange(kit.db, w, { email: NEW }, config))).toMatchObject({
      status: 400,
      fields: { email: 'same' },
    })
    const first = value(
      await requestEmailChange(kit.db, w, { email: 'camille.a@exemple.test' }, config),
    )
    const second = value(
      await requestEmailChange(kit.db, w, { email: 'camille.b@exemple.test' }, config),
    )
    if (first.code !== second.code) {
      expect(
        refusal(await confirmEmailChange(kit.db, w, { code: first.code }, config)),
      ).toMatchObject({ fields: { code: 'invalid' } })
    }
    const late = await kit.as(PEOPLE.client, 'investor', at(6, 10 * 60_000 + 1))
    expect(
      refusal(await confirmEmailChange(kit.db, late, { code: second.code }, config)),
    ).toMatchObject({ status: 400, fields: { code: 'expired' } })
  })

  it('refuses at confirmation an address taken meanwhile', async () => {
    const w = await kit.as(PEOPLE.client, 'investor', at(9))
    const ADDRESS = 'camille.prise@exemple.test'
    const asked = value(await requestEmailChange(kit.db, w, { email: ADDRESS }, config))
    const LP = seedId('user', 'lp2-admin')
    const [lp] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, LP))
    await kit.db.update(t.appUser).set({ email: ADDRESS }).where(eq(t.appUser.id, LP))
    expect(
      refusal(await confirmEmailChange(kit.db, w, { code: asked.code }, config)),
    ).toMatchObject({ status: 409, current: 'email_taken' })
    await kit.db
      .update(t.appUser)
      .set({ email: lp?.email as string })
      .where(eq(t.appUser.id, LP))
  })

  it('ends the other sessions and the codes sent before, once the address changes', async () => {
    const mine = await openSession(PEOPLE.client, { expiresAt: at(20), lastSeenAt: at(12) })
    const another = await openSession(PEOPLE.client, { expiresAt: at(20), lastSeenAt: at(12) })
    const [code] = await kit.db
      .insert(t.signInCode)
      .values({
        audience: 'investor',
        emailHash: 'h',
        inboxHash: 'h',
        userId: PEOPLE.client,
        codeHash: 'c',
        linkTokenHash: 'l',
        ipHash: 'i',
        expiresAt: at(13),
      })
      .returning({ id: t.signInCode.id })
    // Another account's session and code, which the change never touches.
    const OTHER = seedId('user', 'lp2-signatory-2')
    const theirs = await openSession(OTHER, { expiresAt: at(20), lastSeenAt: at(12) })
    const [theirCode] = await kit.db
      .insert(t.signInCode)
      .values({
        audience: 'investor',
        emailHash: 'h2',
        inboxHash: 'h2',
        userId: OTHER,
        codeHash: 'c2',
        linkTokenHash: 'l2',
        ipHash: 'i',
        expiresAt: at(13),
      })
      .returning({ id: t.signInCode.id })
    const w = await from(mine, at(12))
    const asked = value(
      await requestEmailChange(kit.db, w, { email: 'camille.fin@exemple.test' }, config),
    )
    value(await confirmEmailChange(kit.db, w, { code: asked.code }, config))
    const rows = await kit.db
      .select({ id: t.session.id, revokedAt: t.session.revokedAt })
      .from(t.session)
      .where(sql`${t.session.id} IN (${mine}, ${another}, ${theirs})`)
    expect(rows.find((r) => r.id === mine)?.revokedAt).toBe(null)
    expect(rows.find((r) => r.id === another)?.revokedAt).not.toBe(null)
    expect(rows.find((r) => r.id === theirs)?.revokedAt).toBe(null)
    const codes = await kit.db
      .select({ id: t.signInCode.id, consumedAt: t.signInCode.consumedAt })
      .from(t.signInCode)
      .where(sql`${t.signInCode.id} IN (${code?.id as string}, ${theirCode?.id as string})`)
    expect(codes.find((c) => c.id === code?.id)?.consumedAt).not.toBe(null)
    expect(codes.find((c) => c.id === theirCode?.id)?.consumedAt).toBe(null)
    // Each session ended has its line, as « Déconnecter » writes one.
    const [closed] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'auth.session_closed'),
          sql`${t.timelineEvent.after}->>'sessionId' = ${another}`,
        ),
      )
    expect(closed?.after).toMatchObject({ by: 'email_change' })
  })

  it('confirms the account’s own ask only, never another account’s', async () => {
    const OTHER = seedId('user', 'lp2-signatory-2')
    await bornOfSignUp(OTHER)
    const mine = value(
      await requestEmailChange(
        kit.db,
        await kit.as(PEOPLE.client, 'investor', at(14)),
        { email: 'camille.sienne@exemple.test' },
        config,
      ),
    )
    const theirs = value(
      await requestEmailChange(
        kit.db,
        await kit.as(OTHER, 'investor', at(14, 1000)),
        { email: 'autre.compte@exemple.test' },
        config,
      ),
    )
    const w = await kit.as(PEOPLE.client, 'investor', at(14, 2000))
    if (theirs.code !== mine.code) {
      expect(
        refusal(await confirmEmailChange(kit.db, w, { code: theirs.code }, config)),
      ).toMatchObject({ status: 400 })
    }
    expect(value(await confirmEmailChange(kit.db, w, { code: mine.code }, config))).toEqual({
      email: 'camille.sienne@exemple.test',
    })
    const [other] = await kit.db
      .select({ usedAt: t.emailChange.usedAt, attempts: t.emailChange.attempts })
      .from(t.emailChange)
      .where(eq(t.emailChange.userId, OTHER))
      .orderBy(desc(t.emailChange.createdAt))
      .limit(1)
    expect(other).toEqual({ usedAt: null, attempts: 0 })
    const [user] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, OTHER))
    expect(user?.email).not.toBe('autre.compte@exemple.test')
  })

  it('bounds the codes to one inbox to three an hour, whichever accounts ask', async () => {
    const ADDRESS = 'inconnu@gmail.com'
    for (let i = 0; i < 3; i++) {
      await kit.db.insert(t.emailChange).values({
        userId: seedId('user', 'lp2-admin'),
        email: ADDRESS,
        inboxHash: inboxKey(config, ADDRESS),
        codeHash: 'x',
        expiresAt: at(15, 600_000),
        createdAt: at(15),
      })
    }
    const w = await kit.as(PEOPLE.client, 'investor', at(15, 1000))
    // The same inbox, by its case, its `+tag` or a Gmail dot (#160).
    for (const variant of ['Inconnu@gmail.com', 'inconnu+1@gmail.com', 'in.connu@gmail.com']) {
      expect(refusal(await requestEmailChange(kit.db, w, { email: variant }, config))).toEqual({
        ok: false,
        status: 429,
        error: 'too_many_requests',
      })
    }
  })
})

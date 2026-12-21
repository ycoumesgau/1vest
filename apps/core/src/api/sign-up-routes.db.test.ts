import { and, desc, eq, like } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { digest, unseal } from '../domain/auth/secrets'
import { invitedAddress } from '../domain/auth/signIn'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import { OUTSIDE_EMAILS_PARAMETER } from '../domain/outbox/outside'
import { seedId } from '../domain/seed/ids'
import { authConfig } from './context'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The lot 2 doors of sign-in, through their routes: the invitation's token alone asks and uses
 * the code (INV-03, the address never shown), a sign-up at the day's cap is refused at once,
 * and INV-04's notice is dated on the account.
 */
let kit: RouteKit
const secret = 's'.repeat(40)
beforeAll(async () => {
  kit = await openRoutes()
  // The demo mailbox, which the guards and the invitations count from (the seed's).
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
}, 180_000)
afterAll(async () => kit?.close())

const latest = async (template: string, address: string) =>
  (
    await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, address),
          like(t.outboxMessage.template, template),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
  )[0]

describe('the invitation’s token alone (INV-03)', () => {
  it('sends the code to the invited address and opens its session, the address never asked', async () => {
    const adviser = await kit.signIn('cgp-conseillere', 'partner')
    const email = 'demo.mailbox+jeton@example.test'
    const created = await kit.call(
      'POST',
      '[audience]/clients',
      { audience: 'partner' },
      {
        token: adviser,
        body: {
          entryMode: 'invite',
          civility: 'mr',
          firstNames: 'Jules',
          lastName: 'Jeton',
          email,
          mobilePhone: '+33600000003',
          message: 'Bonjour, voici votre espace.',
        },
      },
    )
    expect(created.status).toBe(201)
    const invited = await latest('invitation.%', email)
    const { link } = unseal(secret, invited?.params.sealed as string) as { link: string }
    const invitation = new URL(link).searchParams.get('token') as string

    const asked = await kit.call(
      'POST',
      'auth/[audience]/code',
      { audience: 'investor' },
      { body: { invitation } },
    )
    expect(asked).toEqual({ status: 202, body: { status: 'sent' } })
    const mail = await latest('sign-in.investor', email)
    const { code } = unseal(secret, mail?.params.sealed as string) as { code: string }
    const opened = await kit.call(
      'POST',
      'auth/[audience]/session',
      { audience: 'investor' },
      { body: { invitation, code } },
    )
    expect(opened.status).toBe(201)
    // The account is the invited address's, with its grant on the client.
    const me = await kit.call(
      'GET',
      '[audience]/me',
      { audience: 'investor' },
      { token: opened.body.token as string },
    )
    const [account] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(eq(t.appUser.email, email))
    expect((me.body.user as { id: string }).id).toBe(account?.id)
    // A token no longer open sends nothing, though the address now has an account.
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: new Date() })
      .where(eq(t.invitation.tokenHash, digest(secret, 'invitation', invitation)))
    const mails = async () =>
      (
        await kit.db
          .select({ id: t.outboxMessage.id })
          .from(t.outboxMessage)
          .where(eq(t.outboxMessage.recipientAddress, email))
      ).length
    const before = await mails()
    expect(
      await kit.call(
        'POST',
        'auth/[audience]/code',
        { audience: 'investor' },
        { body: { invitation } },
      ),
    ).toEqual({ status: 202, body: { status: 'sent' } })
    expect(await mails()).toBe(before)
    // Nor is the token a door to another portal, even an open one.
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: null })
      .where(eq(t.invitation.tokenHash, digest(secret, 'invitation', invitation)))
    expect(await invitedAddress(kit.db, authConfig(), 'investor', invitation)).toBe(email)
    for (const audience of ['partner', 'backoffice'] as const) {
      expect(await invitedAddress(kit.db, authConfig(), audience, invitation)).toBeNull()
    }
  })

  it('answers a token no invitation holds as any address, and sends nothing', async () => {
    const before = await kit.db.select({ id: t.signInCode.id }).from(t.signInCode)
    const invitation = 'x'.repeat(43)
    expect(
      await kit.call(
        'POST',
        'auth/[audience]/code',
        { audience: 'investor' },
        { body: { invitation } },
      ),
    ).toEqual({ status: 202, body: { status: 'sent' } })
    expect(await kit.db.select({ id: t.signInCode.id }).from(t.signInCode)).toHaveLength(
      before.length,
    )
    expect(
      (
        await kit.call(
          'POST',
          'auth/[audience]/session',
          { audience: 'investor' },
          { body: { invitation, code: '123456' } },
        )
      ).status,
    ).toBe(400)
    // Neither an address nor a token: refused as an address that is not one.
    expect(
      (await kit.call('POST', 'auth/[audience]/code', { audience: 'investor' }, { body: {} }))
        .status,
    ).toBe(400)
    // A token is the investor portal's door only.
    expect(
      (
        await kit.call(
          'POST',
          'auth/[audience]/code',
          { audience: 'partner' },
          { body: { invitation } },
        )
      ).status,
    ).toBe(400)
  })
})

describe('a sign-up at the day’s cap', () => {
  it('is refused at once: 429, the outside e-mails named', async () => {
    // The day's outside e-mails all carried: the cap lowered to one, and one sent.
    await setLimit(kit.db, OUTSIDE_EMAILS_PARAMETER, 1)
    await kit.db.insert(t.outboxMessage).values({
      channel: 'email',
      recipientAddress: 'early.visitor@example.org',
      template: 'notice.E6',
      sendingApp: 'investor',
      params: {},
      status: 'sent',
      sentAt: new Date(),
      createdAt: new Date(),
    })
    const asked = await kit.call(
      'POST',
      'auth/[audience]/code',
      { audience: 'investor' },
      {
        body: {
          email: 'late.visitor@example.org',
          signUp: { firstNames: 'Noé', lastName: 'Tardif', phone: '+33600000004', consent: true },
        },
      },
    )
    expect(asked).toEqual({ status: 429, body: { error: 'daily_cap', feature: 'outside_emails' } })
  })
})

describe('INV-04’s notice', () => {
  it('is dated on the account by `me/welcome`, and `me` answers it', async () => {
    // The seed's clients are past the notice (INV-04): client 1, as one who has not accepted it.
    await kit.db
      .update(t.appUser)
      .set({ noticeAcceptedAt: null })
      .where(eq(t.appUser.id, seedId('user', 'client-1')))
    const client = await kit.signIn('client1', 'investor')
    const me = () => kit.call('GET', '[audience]/me', { audience: 'investor' }, { token: client })
    const user = async () => (await me()).body.user as Record<string, unknown>
    expect((await user()).noticeAcceptedAt).toBeNull()
    const welcomed = await kit.call(
      'POST',
      '[audience]/me/welcome',
      { audience: 'investor' },
      { token: client, body: { locale: 'en' } },
    )
    expect(welcomed.status).toBe(200)
    const after = await user()
    expect(typeof after.noticeAcceptedAt).toBe('string')
    expect(after.locale).toBe('en')
  })

  it('takes `notice: false` from an LP team’s member only, recorded as `user.welcomed` (#721 point 16)', async () => {
    const welcome = (token: string, body: Record<string, unknown>) =>
      kit.call('POST', '[audience]/me/welcome', { audience: 'investor' }, { token, body })
    const rows = async (id: string) =>
      (
        await kit.db
          .select({ action: t.timelineEvent.action })
          .from(t.timelineEvent)
          .where(and(eq(t.timelineEvent.subjectType, 'user'), eq(t.timelineEvent.subjectId, id)))
      )
        .map((r) => r.action)
        .filter((a) => a === 'user.welcomed' || a === 'user.notice_accepted')
    const client = await kit.signIn('client1', 'investor')
    expect((await welcome(client, { locale: 'fr', notice: false })).status).toBe(403)
    expect((await welcome(client, { locale: 'fr', notice: null })).status).toBe(400)
    const hugues = seedId('user', 'montclar-hugues')
    await kit.db.update(t.appUser).set({ noticeAcceptedAt: null }).where(eq(t.appUser.id, hugues))
    const lp = await kit.signIn('lp-montclar-hugues', 'investor')
    expect((await welcome(lp, { locale: 'fr', notice: false })).status).toBe(200)
    expect(await rows(hugues)).toEqual(['user.welcomed'])
  })
})

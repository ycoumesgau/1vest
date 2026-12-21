import { and, eq, gte } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { INVITATION_EMAILS, NOTICE_EMAILS } from '../../email/compose'
import { makeDeliver } from '../../email/deliver'
import { seal, unseal } from '../auth/secrets'
import { requestCode, verifyCode } from '../auth/signIn'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { type Kit, openKit, PEOPLE } from '../test-kit'
import type { OutboxRow } from './delivery'
import {
  CARRIED_PARAMETER,
  EMAILS_PARAMETER,
  OUTSIDE_EMAILS_PARAMETER,
  outsideVerdict,
  parisDayStart,
  SIGN_UP_ORIGIN,
  totalVerdict,
} from './outside'

/**
 * What leaves for an address outside the demo mailbox (issue #160): a created account's own
 * e-mails, under the day's cap; nothing else, whatever its template.
 */
const MAILBOX = 'demo.mailbox@example.test'
const SECRET = 's'.repeat(40)
const PORTALS = {
  investor: 'https://investor.example.test',
  partner: 'https://partner.example.test',
  backoffice: 'https://backoffice.example.test',
}
let kit: Kit
let created: string

beforeAll(async () => {
  kit = await openKit()
  // A visitor's account: the direct sign-up at an outside address, born as its code is used.
  const auth = { secret: SECRET, portalUrls: PORTALS, mailbox: MAILBOX }
  const email = 'lea.exemple@example.org'
  await requestCode(kit.db, auth, {
    audience: 'investor',
    email,
    ip: '203.0.113.7',
    signUp: { firstNames: 'Léa', lastName: 'Exemple', phone: '+33600000000', consent: true },
  })
  const [sent] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.recipientAddress, email))
  const { code } = unseal(SECRET, sent?.params.sealed as string)
  const opened = await verifyCode(kit.db, auth, { audience: 'investor', email, code: code ?? '' })
  if (opened.status !== 'opened') throw new Error('no account created')
  created = opened.userId
}, 180_000)
afterAll(async () => kit?.close())

const row = (over: Partial<OutboxRow>): OutboxRow =>
  ({
    id: '00000000-0000-4000-8000-000000000000',
    channel: 'email',
    recipientUserId: null,
    recipientAddress: 'lea.exemple@example.org',
    template: 'sign-in.investor',
    persona: null,
    sendingApp: 'investor',
    params: { locale: 'fr', origin: SIGN_UP_ORIGIN },
    status: 'pending',
    attempts: 0,
    createdAt: new Date(),
    ...over,
  }) as OutboxRow

const verdict = (over: Partial<OutboxRow>) => outsideVerdict(kit.db, row(over), MAILBOX)

describe('an e-mail to an address outside the demo mailbox', () => {
  it("leaves when it is a sign-up's own code, or any e-mail of an account born of the sign-up", async () => {
    expect(await verdict({})).toBe('allowed')
    expect(
      await verdict({ recipientUserId: created, template: 'notice.E6', params: { locale: 'fr' } }),
    ).toBe('allowed')
  })

  it('is refused otherwise, whatever its template', async () => {
    const refused = await Promise.all([
      // A code without the sign-in's mark, or another audience's.
      verdict({ params: { locale: 'fr' } }),
      verdict({ template: 'sign-in.partner' }),
      // An invitation, never: the invited person would sit where every visitor goes.
      verdict({ template: 'invitation.E2', params: { locale: 'fr', origin: SIGN_UP_ORIGIN } }),
      // A persona's account, written to an outside address.
      verdict({ recipientUserId: PEOPLE.client, template: 'notice.E6', params: {} }),
      // The account born of the sign-up, but to another address than its own.
      verdict({ recipientUserId: created, recipientAddress: 'someone@example.org' }),
      // An address a header could read twice.
      verdict({ recipientAddress: 'x>,<y@example.org' }),
    ])
    expect(refused).toEqual(Array(6).fill('not_a_created_account'))
  })

  it('stops at the day’s cap, counted from midnight in Paris; the personas’ e-mails go on', async () => {
    await setLimit(kit.db, OUTSIDE_EMAILS_PARAMETER, 2)
    const sent = (to: string, sentAt = new Date()) =>
      kit.db.insert(t.outboxMessage).values({
        channel: 'email',
        recipientAddress: to,
        template: 'notice.E6',
        sendingApp: 'investor',
        params: {},
        status: 'sent',
        sentAt,
        createdAt: sentAt,
      })
    // Yesterday's, and the personas', do not count.
    await sent('lea.exemple@example.org', new Date(parisDayStart(new Date()).getTime() - 60_000))
    await sent(`${MAILBOX.replace('@', '+client1@')}`)
    await sent('lea.exemple@example.org')
    expect(await verdict({})).toBe('allowed')
    await sent('other.visitor@example.org')
    expect(await verdict({})).toBe('daily_cap')
    // A sign-up meanwhile is refused at once (D1 v182), whether the address has an account or
    // not; one inside the demo mailbox, or a sign-in without the form, still gets its code.
    const auth = { secret: SECRET, portalUrls: PORTALS, mailbox: MAILBOX }
    const signUp = {
      firstNames: 'Noé',
      lastName: 'Exemple',
      phone: '+33600000001',
      consent: true as const,
    }
    const ask = (email: string, form = true) =>
      requestCode(kit.db, auth, {
        audience: 'investor',
        email,
        ip: '203.0.113.8',
        ...(form ? { signUp } : {}),
      })
    expect(await ask('new.visitor@example.org')).toEqual({ status: 'daily_cap' })
    expect(await ask('lea.exemple@example.org')).toEqual({ status: 'daily_cap' })
    expect(await ask(MAILBOX.replace('@', '+visitor@'))).toEqual({ status: 'sent' })
    expect(await ask('lea.exemple@example.org', false)).toEqual({ status: 'sent' })
    const deliver = makeDeliver({
      secret: SECRET,
      portalUrls: PORTALS,
      template: async () => null,
      mailbox: MAILBOX,
      transport: async () => ({ status: 'sent', providerMessageId: 'x' }),
      outside: (r) => outsideVerdict(kit.db, r, MAILBOX),
    })
    const notice = row({
      recipientUserId: created,
      template: 'notice.E6',
      params: { locale: 'fr', code: 'N7', target: '/' },
    })
    expect(await deliver(notice)).toEqual({ status: 'failed', error: 'daily_cap', retry: false })
    await setLimit(kit.db, OUTSIDE_EMAILS_PARAMETER, 10)
    expect(await deliver(notice)).toEqual({ status: 'sent', providerMessageId: 'x' })
    expect(await ask('new.visitor@example.org')).toEqual({ status: 'sent' })
    await setLimit(kit.db, OUTSIDE_EMAILS_PARAMETER, null)
  })

  it('stops every e-mail at the day’s cap in all, the aliases of the mailbox included (#234)', async () => {
    const today = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.status, 'sent'),
          gte(t.outboxMessage.sentAt, parisDayStart(new Date())),
        ),
      )
    await setLimit(kit.db, EMAILS_PARAMETER, today.length + 1)
    const sends: string[] = []
    const deliver = makeDeliver({
      secret: SECRET,
      portalUrls: PORTALS,
      template: async () => null,
      mailbox: MAILBOX,
      transport: async (mail) => {
        sends.push(mail.to)
        await kit.db.insert(t.outboxMessage).values({
          channel: 'email',
          recipientAddress: mail.to,
          template: 'notice.E6',
          sendingApp: 'investor',
          params: {},
          status: 'sent',
          sentAt: new Date(),
        })
        return { status: 'sent', providerMessageId: 'x' }
      },
      outside: (r) => outsideVerdict(kit.db, r, MAILBOX),
      total: () => totalVerdict(kit.db),
    })
    // A persona's notice at an alias: one left, then none.
    const persona = row({
      recipientAddress: MAILBOX.replace('@', '+client1@'),
      persona: 'client1',
      template: 'notice.E6',
      params: { locale: 'fr', code: 'N7', target: '/' },
    })
    expect(await deliver(persona)).toEqual({ status: 'sent', providerMessageId: 'x' })
    expect(await deliver(persona)).toEqual({ status: 'failed', error: 'daily_cap', retry: false })
    // A created account's own code too, although the outside cap is far from reached.
    expect(await verdict({})).toBe('allowed')
    const sealed = seal(SECRET, { code: '123456', link: 'https://investor.example.test/' })
    const ownCode = row({ params: { locale: 'fr', origin: SIGN_UP_ORIGIN, sealed } })
    expect(await deliver(ownCode)).toEqual({ status: 'failed', error: 'daily_cap', retry: false })
    expect(sends.length).toBe(1)
    // A reset's carried count counts too.
    await setLimit(kit.db, EMAILS_PARAMETER, today.length + 3)
    expect(await totalVerdict(kit.db)).toBe('allowed')
    await kit.db
      .insert(t.parameter)
      .values({
        key: CARRIED_PARAMETER,
        value: {
          day: parisDayStart(new Date()).toISOString(),
          outsideEmails: 0,
          emails: 2,
          uploads: {},
        },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: t.parameter.key,
        set: {
          value: {
            day: parisDayStart(new Date()).toISOString(),
            outsideEmails: 0,
            emails: 2,
            uploads: {},
          },
        },
      })
    expect(await totalVerdict(kit.db)).toBe('daily_cap')
    await setLimit(kit.db, EMAILS_PARAMETER, null)
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, CARRIED_PARAMETER))
  })
})

describe('a delivery, template by template, to an outside address (issue #160, point 2)', () => {
  const outside = 'lea.exemple@example.org'
  const deliver = makeDeliver({
    secret: SECRET,
    portalUrls: PORTALS,
    template: async () => null,
    mailbox: MAILBOX,
    transport: async () => ({ status: 'sent', providerMessageId: 'x' }),
    outside: (r) => outsideVerdict(kit.db, r, MAILBOX),
  })
  const sealed = (link: string) => seal(SECRET, { code: '123456', link })
  // Every template the outbox writes, rendered as it would be, to the created account or not.
  const templates: { template: string; app: string; params: Record<string, string> }[] = [
    ...(['investor', 'partner', 'backoffice'] as const).map((app) => ({
      template: `sign-in.${app}`,
      app,
      params: { locale: 'fr', sealed: sealed(`${PORTALS[app]}/auth/link?token=x`) },
    })),
    ...INVITATION_EMAILS.map((kind) => ({
      template: `invitation.${kind}`,
      app: 'investor',
      params: {
        locale: 'fr',
        sealed: sealed(`${PORTALS.investor}/invitation?token=x`),
        sentAt: new Date().toISOString(),
        validDays: '7',
      },
    })),
    ...NOTICE_EMAILS.map((kind) => ({
      template: `notice.${kind}`,
      app: 'investor',
      params: { locale: 'fr', code: 'N1', target: '/' },
    })),
    {
      template: 'signature-code',
      app: 'investor',
      params: {
        locale: 'fr',
        sealed: seal(SECRET, { code: '123456' }),
        requestedAt: new Date().toISOString(),
        validMinutes: '10',
      },
    },
  ]
  const outcome = async (over: Partial<OutboxRow>) => (await deliver(row(over))).status

  it('lets out the sign-up’s own code, and every e-mail to the account born of it', async () => {
    const own = templates[0]
    expect(
      await outcome({ params: { ...own?.params, origin: SIGN_UP_ORIGIN }, sendingApp: 'investor' }),
    ).toBe('sent')
    for (const m of templates.filter((x) => !x.template.startsWith('invitation.'))) {
      if (m.template.startsWith('sign-in.') && m.app !== 'investor') continue
      expect([
        m.template,
        await outcome({ ...m, sendingApp: m.app, recipientUserId: created }),
      ]).toEqual([m.template, 'sent'])
    }
  })

  it('refuses every other template, and every e-mail to another account', async () => {
    const refused = (template: string) => [template, 'outside_demo_mailbox']
    for (const m of templates) {
      const base = { template: m.template, sendingApp: m.app, recipientAddress: outside }
      // No account, without the sign-in's mark: a code, an invitation or a notice alike.
      const anyone = await deliver(row({ ...base, params: m.params }))
      expect([m.template, anyone.status === 'failed' && anyone.error]).toEqual(refused(m.template))
      // A persona's account, written to this address, with the mark or not.
      const persona = await deliver(
        row({
          ...base,
          recipientUserId: PEOPLE.client,
          params: { ...m.params, origin: SIGN_UP_ORIGIN },
        }),
      )
      expect([m.template, persona.status === 'failed' && persona.error]).toEqual(
        refused(m.template),
      )
    }
    // An invitation never leaves, marked or to the created account itself: the invited person
    // would sit where every visitor goes.
    for (const kind of INVITATION_EMAILS) {
      const m = templates.find((x) => x.template === `invitation.${kind}`)
      for (const over of [
        { params: { ...m?.params, origin: SIGN_UP_ORIGIN } },
        { recipientUserId: created },
      ]) {
        const sent = await deliver(
          row({ template: m?.template, sendingApp: 'investor', params: m?.params, ...over }),
        )
        expect([kind, sent.status === 'failed' && sent.error]).toEqual([
          kind,
          'outside_demo_mailbox',
        ])
      }
    }
  })
})

describe('the day in Paris', () => {
  it('starts at midnight Paris time, in winter and in summer', () => {
    // 23:30 in Paris is still the 29th; half past midnight is the 30th.
    expect(parisDayStart(new Date('2026-11-29T22:30:00Z')).toISOString()).toBe(
      '2026-11-28T23:00:00.000Z',
    )
    expect(parisDayStart(new Date('2026-11-29T23:30:00Z')).toISOString()).toBe(
      '2026-11-29T23:00:00.000Z',
    )
    expect(parisDayStart(new Date('2026-11-29T12:00:00Z')).toISOString()).toBe(
      '2026-11-28T23:00:00.000Z',
    )
    expect(parisDayStart(new Date('2026-07-01T10:00:00Z')).toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    )
    // The days the clocks change: the offset of that midnight, all day long.
    for (const at of ['2026-03-29T00:30:00Z', '2026-03-29T10:00:00Z', '2026-03-29T21:30:00Z']) {
      expect(parisDayStart(new Date(at)).toISOString()).toBe('2026-03-28T23:00:00.000Z')
    }
    for (const at of ['2026-10-24T22:30:00Z', '2026-10-25T10:00:00Z', '2026-10-25T22:30:00Z']) {
      expect(parisDayStart(new Date(at)).toISOString()).toBe('2026-10-24T22:00:00.000Z')
    }
  })
})

import { randomUUID } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeDatabase } from '../../api/context'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { seed } from '../seed'
import { aliasAddress, mailbox } from '../seed/personas'
import { unseal } from './secrets'
import {
  APP_SESSION_IDLE_PARAMETER,
  type AuthConfig,
  authenticate,
  CODES_PER_EMAIL_PER_HOUR,
  CODES_PER_IP_PER_HOUR,
  requestCode,
  revokeSession,
  SESSION_IDLE_PARAMETER,
  verifyCode,
  verifyLink,
} from './signIn'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const box = mailbox(env)
const client1 = aliasAddress('client1', box)
const adviser = aliasAddress('cgp-conseillere', box)
const secret = 's'.repeat(40)
const portalUrls = {
  investor: 'https://investor.example.test',
  partner: 'https://partner.example.test',
  backoffice: 'https://backoffice.example.test',
}

let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
let clock = new Date('2026-11-25T08:00:00.000Z')
/** A clock that moves by a millisecond at each reading, so rows written in turn are ordered. */
const config: AuthConfig = {
  secret,
  portalUrls,
  now: () => {
    clock = new Date(clock.getTime() + 1)
    return clock
  },
}
const later = (minutes: number) => {
  clock = new Date(clock.getTime() + minutes * 60_000)
}
/** Each test asks from its own IP, so the per-IP limit belongs to the test that measures it. */
const ip = () => `198.51.100.${Math.floor(Math.random() * 250)}-${randomUUID()}`

/** The code and link a request just put in the outbox, as only the sender can read them. */
async function lastSent(address: string) {
  const [row] = await conn.db
    .select()
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.recipientAddress, address))
    .orderBy(sql`${t.outboxMessage.createdAt} DESC, ${t.outboxMessage.id} DESC`)
    .limit(1)
  if (!row) throw new Error(`nothing sent to ${address}`)
  return { row, ...(unseal(secret, row.params.sealed as string) as { code: string; link: string }) }
}

const outboxCount = async () =>
  Number((await conn.db.select({ n: sql`count(*)` }).from(t.outboxMessage))[0]?.n)

async function signIn(
  email = client1,
  audience: 'investor' | 'partner' | 'backoffice' = 'investor',
) {
  expect(await requestCode(conn.db, config, { audience, email, ip: ip() })).toEqual({
    status: 'sent',
  })
  const { code } = await lastSent(email)
  const opened = await verifyCode(conn.db, config, { audience, email, code })
  if (opened.status !== 'opened') throw new Error(`not opened: ${opened.status}`)
  return opened
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  await closeDatabase()
  await conn?.pool.end()
  await database?.drop()
})

describe('requesting a code', () => {
  it('writes the e-mail to the outbox for a known user, with nothing usable in clear', async () => {
    const before = await outboxCount()
    const result = await requestCode(conn.db, config, {
      audience: 'investor',
      email: `  ${client1.toUpperCase()} `,
      ip: ip(),
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    })
    expect(result).toEqual({ status: 'sent' })
    expect(await outboxCount()).toBe(before + 1)
    const { row, code, link } = await lastSent(client1)
    expect(row.template).toBe('sign-in.investor')
    expect(row.channel).toBe('email')
    expect(row.persona).toBe('client1')
    expect(row.sendingApp).toBe('investor')
    expect(row.params).toMatchObject({ locale: 'fr', device: 'iPhone', validMinutes: '10' })
    expect(code).toMatch(/^\d{6}$/)
    const url = new URL(link)
    expect(url.origin + url.pathname).toBe('https://investor.example.test/auth/link')
    const token = url.searchParams.get('token') ?? ''
    expect(token.length).toBeGreaterThan(40)
    // Neither the code nor the link token is stored in clear, in the outbox or with the code.
    const [stored] = await conn.db
      .select()
      .from(t.signInCode)
      .orderBy(sql`${t.signInCode.createdAt} DESC`)
      .limit(1)
    const everything = JSON.stringify({ row, stored })
    expect(everything.includes(code)).toBe(false)
    expect(everything.includes(token)).toBe(false)
    expect(everything.toLowerCase().includes(client1.split('@')[0] as string)).toBe(true)
    expect(JSON.stringify(stored).toLowerCase().includes('client1')).toBe(false)
    const [event] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'auth.code_requested'))
    expect(event?.subjectId).toBe(row.recipientUserId)
    expect(event?.visibleToClient).toBe('no')
  })

  it('answers the same for an unknown address, or a user of another audience, and sends nothing', async () => {
    const before = await outboxCount()
    for (const [audience, email] of [
      ['investor', 'nobody@example.test'],
      ['partner', client1],
      ['investor', adviser],
    ] as const) {
      expect(await requestCode(conn.db, config, { audience, email, ip: ip() })).toEqual({
        status: 'sent',
      })
    }
    expect(await outboxCount()).toBe(before)
  })

  it('sends nothing to a disabled user', async () => {
    const email = aliasAddress('lp3-contact', box)
    await conn.db
      .update(t.appUser)
      .set({ disabledAt: clock })
      .where(sql`lower(${t.appUser.email}) = ${email}`)
    const before = await outboxCount()
    await requestCode(conn.db, config, { audience: 'investor', email, ip: ip() })
    expect(await outboxCount()).toBe(before)
    await conn.db
      .update(t.appUser)
      .set({ disabledAt: null })
      .where(sql`lower(${t.appUser.email}) = ${email}`)
  })

  it(`allows ${CODES_PER_EMAIL_PER_HOUR} codes an hour per address, sign-ins counted`, async () => {
    const email = aliasAddress('bo-sales', box)
    later(120)
    // The sign-in's own request counts.
    await signIn(email, 'backoffice')
    const ask = () => requestCode(conn.db, config, { audience: 'backoffice', email, ip: ip() })
    const answers = []
    for (let i = 1; i < CODES_PER_EMAIL_PER_HOUR; i++) answers.push((await ask()).status)
    expect(answers.every((a) => a === 'sent')).toBe(true)
    expect((await ask()).status).toBe('limited')
    // An unknown address is limited the same way.
    const unknown = 'nobody-else@example.test'
    const asks = []
    for (let i = 0; i <= CODES_PER_EMAIL_PER_HOUR; i++) {
      asks.push(
        (await requestCode(conn.db, config, { audience: 'investor', email: unknown, ip: ip() }))
          .status,
      )
    }
    expect(asks.at(-1)).toBe('limited')
    later(61)
    expect((await ask()).status).toBe('sent')
  })

  it(`allows ${CODES_PER_IP_PER_HOUR} codes an hour per IP`, async () => {
    later(120)
    const shared = ip()
    const answers = []
    for (let i = 0; i <= CODES_PER_IP_PER_HOUR; i++) {
      const email = `visitor-${i}@example.test`
      answers.push(
        (await requestCode(conn.db, config, { audience: 'investor', email, ip: shared })).status,
      )
    }
    expect(answers.slice(0, CODES_PER_IP_PER_HOUR).every((a) => a === 'sent')).toBe(true)
    expect(answers.at(-1)).toBe('limited')
  })

  it('counts the variants of an outside inbox together, each alias of the demo mailbox apart (issue #160)', async () => {
    later(120)
    const withBox: AuthConfig = { ...config, mailbox: env.DEMO_MAILBOX }
    const ask = (email: string, audience: 'investor' | 'backoffice' = 'investor') =>
      requestCode(conn.db, withBox, { audience, email, ip: ip() }).then((a) => a.status)
    const variants = ['Jane.Roe+a@gmail.com', 'janeroe@gmail.com', 'j.a.n.e.roe+b@googlemail.com']
    const answers = []
    for (let i = 0; i < CODES_PER_EMAIL_PER_HOUR; i++) {
      answers.push(await ask(variants[i % variants.length] as string))
    }
    expect(answers.every((a) => a === 'sent')).toBe(true)
    expect(await ask('JANEROE+c@gmail.com')).toBe('limited')
    // Another provider keeps its dots: a different inbox.
    expect(await ask('jane.roe@example.org')).toBe('sent')
    // The aliases of the demo mailbox are personas: one used up leaves the others open.
    const sales = aliasAddress('bo-compliance', box)
    for (let i = 0; i < CODES_PER_EMAIL_PER_HOUR; i++) await ask(sales, 'backoffice')
    expect(await ask(sales, 'backoffice')).toBe('limited')
    expect(await ask(aliasAddress('bo-admin', box), 'backoffice')).toBe('sent')
  })

  it('folds only a plain address into its inbox, and ties each code to the exact address (issue #160)', async () => {
    later(120)
    const withBox: AuthConfig = { ...config, mailbox: env.DEMO_MAILBOX }
    const ask = (email: string) =>
      requestCode(conn.db, withBox, { audience: 'investor', email, ip: ip() }).then((a) => a.status)
    // An address outside the strict form keeps its own count: its dots are not an inbox's.
    for (let i = 0; i < CODES_PER_EMAIL_PER_HOUR; i++) await ask('victim!@gmail.com')
    expect(await ask('victim!@gmail.com')).toBe('limited')
    expect(await ask('vic.tim!@gmail.com')).toBe('sent')
    // A sign-up's code opens nothing from another variant of its inbox, and no persona tags it.
    const signUp = {
      firstNames: 'Jane',
      lastName: 'Roe',
      phone: '+33600000003',
      consent: true as const,
    }
    const typed = 'mary.roe+portail@gmail.com'
    await requestCode(conn.db, withBox, { audience: 'investor', email: typed, ip: ip(), signUp })
    const { row, code } = await lastSent(typed)
    expect(row.persona).toBe(null)
    const variant = await verifyCode(conn.db, withBox, {
      audience: 'investor',
      email: 'maryroe@gmail.com',
      code,
    })
    expect(variant.status).toBe('code_expired')
    const opened = await verifyCode(conn.db, withBox, { audience: 'investor', email: typed, code })
    expect(opened.status).toBe('opened')
  })

  it('holds the limit under a burst of simultaneous requests', async () => {
    later(120)
    const email = 'burst@example.test'
    const answers = await Promise.all(
      Array.from({ length: 12 }, () =>
        requestCode(conn.db, config, { audience: 'investor', email, ip: ip() }),
      ),
    )
    expect(answers.filter((a) => a.status === 'sent').length).toBe(CODES_PER_EMAIL_PER_HOUR)
    // Spread over the variants of one inbox, the burst meets one lock and one count (#160).
    const withBox: AuthConfig = { ...config, mailbox: env.DEMO_MAILBOX }
    const variants = [
      'Burst.Box+a@gmail.com',
      'burstbox@gmail.com',
      'b.u.r.s.t.box+b@googlemail.com',
    ]
    const spread = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        requestCode(conn.db, withBox, {
          audience: 'investor',
          email: variants[i % variants.length] as string,
          ip: ip(),
        }),
      ),
    )
    expect(spread.filter((a) => a.status === 'sent').length).toBe(CODES_PER_EMAIL_PER_HOUR)
  })
})

describe('checking a code', () => {
  it('opens a session of the audience, once', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const { code, row } = await lastSent(client1)
    const opened = await verifyCode(conn.db, config, {
      audience: 'investor',
      email: client1,
      code: `${code.slice(0, 3)} ${code.slice(3)}`,
    })
    expect(opened.status).toBe('opened')
    if (opened.status !== 'opened') return
    expect(opened.userId).toBe(row.recipientUserId)
    const session = await authenticate(conn.db, config, {
      token: opened.token,
      audience: 'investor',
    })
    expect(session?.userId).toBe(opened.userId)
    expect(
      await verifyCode(conn.db, config, { audience: 'investor', email: client1, code }),
    ).toEqual({ status: 'code_expired' })
    const [user] = await conn.db.select().from(t.appUser).where(eq(t.appUser.id, opened.userId))
    expect(user?.lastSignInAt?.getTime() ?? 0).toBeGreaterThan(clock.getTime() - 10)
    const [stored] = await conn.db
      .select()
      .from(t.session)
      .where(eq(t.session.userId, opened.userId))
      .orderBy(sql`${t.session.createdAt} DESC`)
      .limit(1)
    expect(stored?.tokenHash.includes(opened.token)).toBe(false)
    expect(stored?.tokenHash).not.toBe(opened.token)
  })

  it('allows three attempts, then asks for a new code', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const { code } = await lastSent(client1)
    const wrong = code === '000000' ? '111111' : '000000'
    const attempt = (c: string) =>
      verifyCode(conn.db, config, { audience: 'investor', email: client1, code: c })
    expect(await attempt(wrong)).toEqual({ status: 'invalid_code', attemptsLeft: 2 })
    expect(await attempt('12ab56')).toEqual({ status: 'invalid_code', attemptsLeft: 1 })
    expect(await attempt(wrong)).toEqual({ status: 'invalid_code', attemptsLeft: 0 })
    expect(await attempt(code)).toEqual({ status: 'code_expired' })
  })

  it('answers an unknown address exactly as a wrong code', async () => {
    later(120)
    const email = 'stranger@example.test'
    await requestCode(conn.db, config, { audience: 'investor', email, ip: ip() })
    const attempt = () =>
      verifyCode(conn.db, config, { audience: 'investor', email, code: '123456' })
    expect(await attempt()).toEqual({ status: 'invalid_code', attemptsLeft: 2 })
    expect(await attempt()).toEqual({ status: 'invalid_code', attemptsLeft: 1 })
    expect(
      await verifyCode(conn.db, config, {
        audience: 'investor',
        email: 'never@example.test',
        code: '1',
      }),
    ).toEqual({ status: 'code_expired' })
  })

  it('keeps only the latest code, for ten minutes', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const first = (await lastSent(client1)).code
    later(1)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const second = (await lastSent(client1)).code
    if (first !== second) {
      expect(
        (await verifyCode(conn.db, config, { audience: 'investor', email: client1, code: first }))
          .status,
      ).toBe('invalid_code')
    }
    later(10)
    expect(
      await verifyCode(conn.db, config, { audience: 'investor', email: client1, code: second }),
    ).toEqual({ status: 'code_expired' })
  })

  it('refuses a code checked by another audience', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const { code } = await lastSent(client1)
    expect(
      (await verifyCode(conn.db, config, { audience: 'partner', email: client1, code })).status,
    ).toBe('code_expired')
  })
})

describe('the link', () => {
  it('opens a session once, within the ten minutes, on its own audience only', async () => {
    later(120)
    const linkOf = async () => {
      await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
      return new URL((await lastSent(client1)).link).searchParams.get('token') ?? ''
    }
    const token = await linkOf()
    expect(await verifyLink(conn.db, config, { audience: 'partner', token })).toEqual({
      status: 'link_invalid',
    })
    expect((await verifyLink(conn.db, config, { audience: 'investor', token })).status).toBe(
      'opened',
    )
    expect(await verifyLink(conn.db, config, { audience: 'investor', token })).toEqual({
      status: 'link_invalid',
    })
    const stale = await linkOf()
    later(11)
    expect(await verifyLink(conn.db, config, { audience: 'investor', token: stale })).toEqual({
      status: 'link_invalid',
    })
    expect(
      await verifyLink(conn.db, config, { audience: 'investor', token: 'x'.repeat(43) }),
    ).toEqual({ status: 'link_invalid' })
  })

  it('dies with the code: a session opened by the code ends the link', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const { code, link } = await lastSent(client1)
    const token = new URL(link).searchParams.get('token') ?? ''
    expect(
      (await verifyCode(conn.db, config, { audience: 'investor', email: client1, code })).status,
    ).toBe('opened')
    expect((await verifyLink(conn.db, config, { audience: 'investor', token })).status).toBe(
      'link_invalid',
    )
  })
  it('dies with a newer request: only the latest link of an address opens', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const older = new URL((await lastSent(client1)).link).searchParams.get('token') ?? ''
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const newer = new URL((await lastSent(client1)).link).searchParams.get('token') ?? ''
    expect(await verifyLink(conn.db, config, { audience: 'investor', token: older })).toEqual({
      status: 'link_invalid',
    })
    expect((await verifyLink(conn.db, config, { audience: 'investor', token: newer })).status).toBe(
      'opened',
    )
  })

  it('dies after three wrong codes', async () => {
    later(120)
    await requestCode(conn.db, config, { audience: 'investor', email: client1, ip: ip() })
    const { code, link } = await lastSent(client1)
    const token = new URL(link).searchParams.get('token') ?? ''
    const wrong = code === '000000' ? '000001' : '000000'
    for (let i = 0; i < 3; i++) {
      await verifyCode(conn.db, config, { audience: 'investor', email: client1, code: wrong })
    }
    expect(await verifyLink(conn.db, config, { audience: 'investor', token })).toEqual({
      status: 'link_invalid',
    })
  })

  it('opens nothing, nor does the code, for a user disabled after the request', async () => {
    const email = aliasAddress('lp3-contact', box)
    const byEmail = sql`lower(${t.appUser.email}) = ${email}`
    for (const how of ['code', 'link'] as const) {
      later(120)
      await requestCode(conn.db, config, { audience: 'investor', email, ip: ip() })
      const { code, link } = await lastSent(email)
      await conn.db.update(t.appUser).set({ disabledAt: clock }).where(byEmail)
      const answer =
        how === 'code'
          ? await verifyCode(conn.db, config, { audience: 'investor', email, code })
          : await verifyLink(conn.db, config, {
              audience: 'investor',
              token: new URL(link).searchParams.get('token') ?? '',
            })
      expect(answer.status, how).not.toBe('opened')
      await conn.db.update(t.appUser).set({ disabledAt: null }).where(byEmail)
    }
  })
})

describe('sessions', () => {
  it('belong to one audience', async () => {
    later(120)
    const opened = await signIn()
    for (const audience of ['partner', 'backoffice'] as const) {
      expect(await authenticate(conn.db, config, { token: opened.token, audience })).toBeNull()
    }
    expect(await authenticate(conn.db, config, { token: null, audience: 'investor' })).toBeNull()
    expect(
      await authenticate(conn.db, config, { token: 'y'.repeat(43), audience: 'investor' }),
    ).toBeNull()
  })

  it('end after thirty minutes without activity, and activity keeps them', async () => {
    later(120)
    const { token } = await signIn()
    const check = () => authenticate(conn.db, config, { token, audience: 'investor' })
    later(29)
    expect(await check()).not.toBeNull()
    later(29)
    expect(await check()).not.toBeNull()
    later(31)
    expect(await check()).toBeNull()
  })

  it('follow the idle parameter, and end at twelve hours whatever the activity', async () => {
    later(120)
    const { token } = await signIn()
    const check = () => authenticate(conn.db, config, { token, audience: 'investor' })
    await conn.db
      .update(t.parameter)
      .set({ value: 5 })
      .where(eq(t.parameter.key, SESSION_IDLE_PARAMETER))
    later(6)
    expect(await check()).toBeNull()
    await conn.db
      .update(t.parameter)
      .set({ value: 30 })
      .where(eq(t.parameter.key, SESSION_IDLE_PARAMETER))
    const second = await signIn()
    // 24 times 29 minutes is 11 h 36; the 25th step passes twelve hours.
    for (let i = 0; i < 25; i++) {
      later(29)
      if (i < 24) {
        expect(
          await authenticate(conn.db, config, { token: second.token, audience: 'investor' }),
          `at ${(i + 1) * 29} minutes`,
        ).not.toBeNull()
      }
    }
    expect(
      await authenticate(conn.db, config, { token: second.token, audience: 'investor' }),
    ).toBeNull()
  })

  it('opened in the app keep the app’s days, not the web’s minutes and hours (#441)', async () => {
    later(120)
    const opened = await signIn()
    const check = () => authenticate(conn.db, config, { token: opened.token, audience: 'investor' })
    const session = await check()
    if (!session) throw new Error('no session')
    const [device] = await conn.db
      .insert(t.device)
      .values({ userId: session.userId, platform: 'ios', lastSeenAt: clock })
      .returning({ id: t.device.id })
    await conn.db
      .update(t.session)
      .set({ deviceId: device?.id })
      .where(eq(t.session.id, session.sessionId))
    // Thirteen hours without activity: past the web's thirty minutes and twelve hours.
    later(13 * 60)
    expect(await check()).not.toBeNull()
    // Twenty-nine days later, still within thirty days of its opening and its last activity.
    later(29 * 24 * 60 - 13 * 60)
    expect(await check()).not.toBeNull()
    // Thirty days after its opening, whatever the activity.
    later(24 * 60)
    expect(await check()).toBeNull()
    // The parameter rules: a day's limit ends the next app session after a day without activity.
    await conn.db
      .update(t.parameter)
      .set({ value: 1 })
      .where(eq(t.parameter.key, APP_SESSION_IDLE_PARAMETER))
    const second = await signIn()
    const own = await authenticate(conn.db, config, { token: second.token, audience: 'investor' })
    if (!own) throw new Error('no session')
    await conn.db
      .update(t.session)
      .set({ deviceId: device?.id })
      .where(eq(t.session.id, own.sessionId))
    later(23 * 60)
    expect(
      await authenticate(conn.db, config, { token: second.token, audience: 'investor' }),
    ).not.toBeNull()
    later(25 * 60)
    expect(
      await authenticate(conn.db, config, { token: second.token, audience: 'investor' }),
    ).toBeNull()
    // Revoking the device ends its session at once, within the web's minutes too (INV-103).
    const third = await signIn()
    const mine = await authenticate(conn.db, config, { token: third.token, audience: 'investor' })
    if (!mine) throw new Error('no session')
    await conn.db
      .update(t.session)
      .set({ deviceId: device?.id })
      .where(eq(t.session.id, mine.sessionId))
    expect(
      await authenticate(conn.db, config, { token: third.token, audience: 'investor' }),
    ).not.toBeNull()
    await conn.db
      .update(t.device)
      .set({ revokedAt: clock })
      .where(eq(t.device.id, device?.id ?? ''))
    expect(
      await authenticate(conn.db, config, { token: third.token, audience: 'investor' }),
    ).toBeNull()
    await conn.db
      .update(t.parameter)
      .set({ value: 30 })
      .where(eq(t.parameter.key, APP_SESSION_IDLE_PARAMETER))
  })

  it('end at sign-out, and when the user is disabled', async () => {
    later(120)
    const opened = await signIn()
    const session = await authenticate(conn.db, config, {
      token: opened.token,
      audience: 'investor',
    })
    if (!session) throw new Error('no session')
    await revokeSession(conn.db, config, session)
    expect(
      await authenticate(conn.db, config, { token: opened.token, audience: 'investor' }),
    ).toBeNull()
    const closed = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'auth.session_closed'),
          eq(t.timelineEvent.subjectId, opened.userId),
        ),
      )
    expect(closed.length).toBeGreaterThan(0)

    const again = await signIn()
    await conn.db.update(t.appUser).set({ disabledAt: clock }).where(eq(t.appUser.id, again.userId))
    expect(
      await authenticate(conn.db, config, { token: again.token, audience: 'investor' }),
    ).toBeNull()
    await conn.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, again.userId))
  })
})

describe('the HTTP routes', () => {
  it('sign in, answer who the session is, and refuse it on another audience', async () => {
    vi.stubEnv('DATABASE_URL', database.url)
    vi.stubEnv('AUTH_SECRET', secret)
    vi.stubEnv('INVESTOR_URL', portalUrls.investor)
    vi.stubEnv('PARTNER_URL', portalUrls.partner)
    vi.stubEnv('BACKOFFICE_URL', portalUrls.backoffice)
    const codeRoute = await import('../../app/v1/auth/[audience]/code/route')
    const sessionRoute = await import('../../app/v1/auth/[audience]/session/route')
    const meRoute = await import('../../app/v1/[audience]/me/route')
    const ctx = (audience: string) => ({ params: Promise.resolve({ audience }) })
    const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
      new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip(), ...headers },
        body: JSON.stringify(payload),
      })

    const email = aliasAddress('cgp-admin', box)
    const asked = await codeRoute.POST(post('http://core.test/x', { email }), ctx('partner'))
    expect(asked.status).toBe(202)
    expect(await asked.json()).toEqual({ status: 'sent' })
    const unknown = await codeRoute.POST(
      post('http://core.test/x', { email: 'nobody@example.test' }),
      ctx('partner'),
    )
    expect(unknown.status).toBe(202)
    expect(await unknown.json()).toEqual({ status: 'sent' })
    expect(
      (await codeRoute.POST(post('http://core.test/x', { email: 'x' }), ctx('partner'))).status,
    ).toBe(400)
    expect((await codeRoute.POST(post('http://core.test/x', { email }), ctx('admin'))).status).toBe(
      404,
    )

    const { code } = await lastSent(email)
    const wrong = await sessionRoute.POST(
      post('http://core.test/x', { email, code: code === '999999' ? '000000' : '999999' }),
      ctx('partner'),
    )
    expect(wrong.status).toBe(400)
    expect(await wrong.json()).toEqual({ error: 'invalid_code', attemptsLeft: 2 })
    const opened = await sessionRoute.POST(
      post('http://core.test/x', { email, code }),
      ctx('partner'),
    )
    expect(opened.status).toBe(201)
    const { token } = (await opened.json()) as { token: string }
    const bearer = { authorization: `Bearer ${token}` }

    const me = await meRoute.GET(
      new Request('http://core.test/x', { headers: bearer }),
      ctx('partner'),
    )
    expect(me.status).toBe(200)
    const body = (await me.json()) as { user: { audience: string }; firms: { role: string }[] }
    expect(body.user.audience).toBe('partner')
    expect(body.firms.map((f) => f.role)).toEqual(['firm_admin'])
    for (const audience of ['investor', 'backoffice']) {
      const refused = await meRoute.GET(
        new Request('http://core.test/x', { headers: bearer }),
        ctx(audience),
      )
      expect(refused.status, audience).toBe(401)
    }

    const out = await sessionRoute.DELETE(
      new Request('http://core.test/x', { method: 'DELETE', headers: bearer }),
      ctx('partner'),
    )
    expect(out.status).toBe(204)
    const after = await meRoute.GET(
      new Request('http://core.test/x', { headers: bearer }),
      ctx('partner'),
    )
    expect(after.status).toBe(401)
  })
})

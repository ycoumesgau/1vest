import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { answer } from '../../api/domain'
import { unseal } from '../auth/secrets'
import { requestCode, verifyCode } from '../auth/signIn'
import * as t from '../db/schema'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import type { OutboxRow } from '../outbox/delivery'
import {
  carriedToday,
  EMAILS_DEFAULT,
  OUTSIDE_EMAILS_DEFAULT,
  outsideVerdict,
  parisDayStart,
  SIGN_UP_ORIGIN,
  totalVerdict,
} from '../outbox/outside'
import { listParameters } from '../parameters/service'
import { reset } from '../seed'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { record } from '../write'
import { CAPS, CARRIED_PARAMETER, type CappedFeature, capReached, UPLOAD_PREPARED } from './caps'
import { setLimit } from './limit-testing'

/** Every capped feature: a guard of the family is held on each of its members. */
const FEATURES = Object.keys(CAPS) as CappedFeature[]

/**
 * A feature's daily cap (issue #160, point 4): a day's share per account, from midnight in
 * Paris; a created account shares it with every account of its inbox. Uploads first.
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
const PARAMETER = CAPS.uploads.parameter
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** The uploads' cap, as a builder sets it in the CMS. */
const setCap = (value: number) => setLimit(kit.db, PARAMETER, value)

/** A document uploaded by this account at this time. */
async function uploaded(userId: string, occurredAt = new Date()) {
  await kit.db.insert(t.timelineEvent).values({
    subjectType: 'holder',
    subjectId: CLIENT_HOLDER,
    holderId: CLIENT_HOLDER,
    actorUserId: userId,
    source: 'in_app',
    action: UPLOAD_PREPARED,
    visibleToClient: 'no',
    occurredAt,
  })
}

const usedToday = async (userId: string, since: Date) =>
  (
    await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, UPLOAD_PREPARED),
          eq(t.timelineEvent.actorUserId, userId),
          gte(t.timelineEvent.occurredAt, since),
        ),
      )
  )[0]?.n ?? 0

/** An account of the direct sign-up at this address, born as its code is used. */
async function signedUp(email: string, ip: string) {
  await requestCode(kit.db, CONFIG, {
    audience: 'investor',
    email,
    ip,
    signUp: { firstNames: 'Léa', lastName: 'Exemple', phone: '+33600000000', consent: true },
  })
  const [sent] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.recipientAddress, email.toLowerCase()))
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { code } = unseal(CONFIG.secret, sent?.params.sealed as string)
  const opened = await verifyCode(kit.db, CONFIG, { audience: 'investor', email, code: code ?? '' })
  if (opened.status !== 'opened') throw new Error(`no account created for ${email}`)
  return opened.userId
}

describe('the daily cap of uploads', () => {
  it('refuses an upload past the day’s share, counted from midnight in Paris, account by account', async () => {
    await setCap(2)
    const storage = memoryStorage()
    const prepare = async (w: Awaited<ReturnType<Kit['client']>>) =>
      prepareUpload(kit.db, w, storage, {
        holderId: CLIENT_HOLDER,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      })
    // Yesterday's upload does not count; today's first one does.
    await uploaded(PEOPLE.client, new Date(parisDayStart(new Date()).getTime() - 60_000))
    await uploaded(PEOPLE.client)
    const prepared = value(await prepare(await kit.client()))
    // The second today reaches the share: no new signed URL, registered or not.
    const refused = { ok: false, status: 429, error: 'daily_cap', feature: 'uploads' }
    expect(refusal(await prepare(await kit.client()))).toEqual(refused)
    expect(await usedToday(PEOPLE.client, parisDayStart(new Date()))).toBe(2)
    // What was prepared within the share is still registered: its share is spent already.
    await storage.write?.(prepared.key, PDF)
    const base = {
      holderId: CLIENT_HOLDER,
      category: 'other',
      title: 'Pièce',
      mimeType: 'application/pdf',
    }
    value(await registerUpload(kit.db, await kit.client(), storage, { ...base, key: prepared.key }))
    expect(refusal(await prepare(await kit.client()))).toEqual(refused)
    // A burst at the edge of the share passes no further than the share: two more of four.
    await setCap(4)
    const burst = await Promise.all(
      Array.from({ length: 6 }, async () => refusal(await prepare(await kit.client()))),
    )
    expect(burst.filter((r) => r === 'ok').length).toBe(2)
    await setCap(2)
    // Another account keeps its own share, and the parameter raises it.
    expect(refusal(await prepare(await kit.middle()))).toBe('ok')
    await setCap(10)
    expect(refusal(await prepare(await kit.client()))).toBe('ok')
    await setLimit(kit.db, PARAMETER, null)
  })

  it('counts every account of a created account’s inbox together, and no persona with them', async () => {
    await setCap(1)
    const first = await signedUp('lea.exemple+portail@gmail.com', '203.0.113.21')
    const second = await signedUp('LeaExemple@googlemail.com', '203.0.113.22')
    const stranger = await signedUp('lea.exemple@example.org', '203.0.113.23')
    expect(await capReached(kit.db, second, 'uploads')).toBe(false)
    await uploaded(first)
    expect(await capReached(kit.db, first, 'uploads')).toBe(true)
    expect(await capReached(kit.db, second, 'uploads')).toBe(true)
    // Another inbox keeps its share; so does a persona, even beside a created account of the
    // demo mailbox, whose inbox is the persona's.
    const insider = await signedUp('demo.mailbox+cap-d@example.test', '203.0.113.24')
    await uploaded(insider)
    expect(await capReached(kit.db, stranger, 'uploads')).toBe(false)
    expect(await capReached(kit.db, PEOPLE.compliance, 'uploads')).toBe(false)
    // A created account at an alias of the demo mailbox counts alone, as a persona does.
    const neighbour = await signedUp('demo.mailbox+cap-e@example.test', '203.0.113.25')
    expect(await capReached(kit.db, neighbour, 'uploads', new Date(), MAILBOX)).toBe(false)
    expect(await capReached(kit.db, insider, 'uploads', new Date(), MAILBOX)).toBe(true)
    await setLimit(kit.db, PARAMETER, null)
  })

  it('keeps the day’s use through a reset, which anyone may run as the administrator', async () => {
    const since = parisDayStart(new Date())
    await kit.db.insert(t.outboxMessage).values(
      Array.from({ length: OUTSIDE_EMAILS_DEFAULT }, (_, i) => ({
        channel: 'email' as const,
        recipientAddress: `stranger.${i}@example.org`,
        template: 'sign-in.investor',
        sendingApp: 'investor',
        params: {},
        status: 'sent' as const,
        sentAt: new Date(),
        createdAt: new Date(),
      })),
    )
    // And as many at the mailbox's aliases as reach the cap in all (#234).
    await kit.db.insert(t.outboxMessage).values(
      Array.from({ length: EMAILS_DEFAULT - OUTSIDE_EMAILS_DEFAULT }, (_, i) => ({
        channel: 'email' as const,
        recipientAddress: MAILBOX.replace('@', `+alias${i}@`),
        template: 'sign-in.investor',
        sendingApp: 'investor',
        params: {},
        status: 'sent' as const,
        sentAt: new Date(),
        createdAt: new Date(),
      })),
    )
    for (let i = await usedToday(PEOPLE.client, since); i < CAPS.uploads.fallback; i++) {
      await uploaded(PEOPLE.client)
    }
    // Every other capped feature used up to its share too (#243: the readings), as its lines.
    const others = FEATURES.filter((f) => f !== 'uploads')
    const w = await kit.client()
    await kit.db.transaction(async (tx) => {
      for (const f of others) {
        for (let i = 0; i < CAPS[f].fallback; i++) {
          await record(tx, w, {
            subjectType: 'subscription',
            subjectId: CLIENT_HOLDER,
            holderId: CLIENT_HOLDER,
            action: CAPS[f].action,
            staffOnly: true,
          })
        }
      }
    })
    const code = {
      id: '00000000-0000-4000-8000-000000000000',
      channel: 'email',
      recipientUserId: null,
      recipientAddress: 'next.stranger@example.org',
      template: 'sign-in.investor',
      persona: null,
      sendingApp: 'investor',
      params: { locale: 'fr', origin: SIGN_UP_ORIGIN },
      status: 'pending',
      attempts: 0,
      createdAt: new Date(),
    } as unknown as OutboxRow
    expect(await outsideVerdict(kit.db, code, MAILBOX)).toBe('daily_cap')
    for (const f of FEATURES) {
      expect(await capReached(kit.db, PEOPLE.client, f, new Date(), MAILBOX), f).toBe(true)
    }
    const sentToday = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(and(eq(t.outboxMessage.status, 'sent'), gte(t.outboxMessage.sentAt, since)))
    // Each reset carries what the last one carried: three in a row give nothing back.
    for (let n = 0; n < 3; n++) {
      await reset(kit.db, { DEMO_MAILBOX: MAILBOX })
      // Carried as it was, never counted twice.
      expect((await carriedToday(kit.db, new Date()))?.emails).toBe(sentToday.length)
      expect(await outsideVerdict(kit.db, code, MAILBOX)).toBe('daily_cap')
      expect(await totalVerdict(kit.db)).toBe('daily_cap')
      for (const f of FEATURES) {
        expect(await capReached(kit.db, PEOPLE.client, f, new Date(), MAILBOX), f).toBe(true)
      }
    }
    // Another account's share is untouched; the next day starts afresh.
    expect(await capReached(kit.db, PEOPLE.compliance, 'uploads', new Date(), MAILBOX)).toBe(false)
    const tomorrow = new Date(Date.now() + 86_400_000)
    expect(await outsideVerdict(kit.db, code, MAILBOX, tomorrow)).toBe('allowed')
    expect(await totalVerdict(kit.db, tomorrow)).toBe('allowed')
    // The carried row is the demo's own record: the administrator's parameters do not list it.
    const listed = value(
      await listParameters(kit.db, await kit.as(PEOPLE.admin, 'backoffice')),
    ).map((p) => p.key)
    expect(listed.includes(CARRIED_PARAMETER)).toBe(false)
    expect(listed.length > 0).toBe(true)
  })

  it('answers 429 with the feature', async () => {
    const response = answer({ ok: false, status: 429, error: 'daily_cap', feature: 'uploads' })
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'daily_cap', feature: 'uploads' })
  })
})

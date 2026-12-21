import { randomUUID } from 'node:crypto'
import { and, count, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getHolder, listNotifications } from '../reads'
import { getFund } from '../reads/funds'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { notify } from '../write'
import { parisClock, runDailySummaries, summaryOf } from './daily-summary'
import {
  getPartnerPreferences,
  getPreferences,
  setPartnerPreference,
  setPreferences,
} from './preferences'

/**
 * PAR-80 « Profil et préférences » and PAR-11 « Notifications » (D2 v144), in `core`: the six
 * categories by two channels, the contact details clients see, the daily summary and its run,
 * the lines that name the client and the fund, and the documents already opened (#327).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const ADMIN = seedId('user', 'adviser-admin')
/** An adviser of another firm, who may not read the client of the seed. */
const OTHER_FIRM = seedId('user', 'other-adviser')

const lines = async (userId: string, code: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))
  )[0]?.n ?? 0
const mails = async (userId: string, template: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, userId),
          eq(t.outboxMessage.channel, 'email'),
          eq(t.outboxMessage.template, template),
        ),
      )
  )[0]?.n ?? 0

describe('PAR-80 « Notifications »: seven categories, two channels', () => {
  it('reads every category on, security locked, no summary; an investor never reads it', async () => {
    const table = value(await getPartnerPreferences(kit.db, await kit.adviser()))
    expect(table.categories.map((c) => c.category)).toEqual([
      'client_subscriptions',
      // « Messages de clients » (#1258, D2 v214 state 5), under « Souscriptions de vos clients ».
      'client_messages',
      'onevest_requests',
      'payments_units',
      'client_files',
      'fund_documents',
      'security',
    ])
    expect(table.categories.every((c) => c.inApp && c.email)).toBe(true)
    expect(table.categories.filter((c) => c.locked).map((c) => c.category)).toEqual(['security'])
    expect(refusal(await getPartnerPreferences(kit.db, await kit.client()))).toMatchObject({
      status: 403,
    })
  })

  it('switches one box, refuses security, an unknown channel and an investor', async () => {
    const w = await kit.adviser()
    const after = value(
      await setPartnerPreference(kit.db, w, {
        category: 'fund_documents',
        channel: 'email',
        enabled: false,
      }),
    )
    expect(after.categories.find((c) => c.category === 'fund_documents')).toMatchObject({
      inApp: true,
      email: false,
    })
    for (const body of [
      { category: 'security', channel: 'email', enabled: false },
      { category: 'fund_documents', channel: 'push', enabled: false },
      { category: 'fund_documents', channel: 'email', enabled: 'no' },
    ])
      expect(refusal(await setPartnerPreference(kit.db, w, body))).toMatchObject({ status: 400 })
    expect(
      refusal(
        await setPartnerPreference(kit.db, await kit.client(), {
          category: 'fund_documents',
          channel: 'in_app',
          enabled: false,
        }),
      ),
    ).toMatchObject({ status: 403 })
  })

  it('writes no line of a category off in the space, and still its e-mail', async () => {
    const w = await kit.adviser()
    value(
      await setPartnerPreference(kit.db, w, {
        category: 'payments_units',
        channel: 'in_app',
        enabled: false,
      }),
    )
    const before = {
      lines: await lines(PEOPLE.adviser, 'N9'),
      mails: await mails(PEOPLE.adviser, 'notice.E6'),
    }
    const middle = await kit.middle()
    await kit.db.transaction((tx) =>
      notify(tx, middle, [PEOPLE.adviser], {
        code: 'N9',
        subjectType: 'holder',
        subjectId: CLIENT_HOLDER,
        target: '/clients',
      }),
    )
    expect(await lines(PEOPLE.adviser, 'N9')).toBe(before.lines)
    expect(await mails(PEOPLE.adviser, 'notice.E6')).toBe(before.mails + 1)
    // Both channels off: nothing at all.
    value(
      await setPartnerPreference(kit.db, w, {
        category: 'payments_units',
        channel: 'email',
        enabled: false,
      }),
    )
    await kit.db.transaction((tx) =>
      notify(tx, middle, [PEOPLE.adviser], {
        code: 'N9',
        subjectType: 'holder',
        subjectId: CLIENT_HOLDER,
        target: '/clients',
      }),
    )
    expect(await lines(PEOPLE.adviser, 'N9')).toBe(before.lines)
    expect(await mails(PEOPLE.adviser, 'notice.E6')).toBe(before.mails + 1)
    // Back on, for the tests that follow.
    value(
      await setPartnerPreference(kit.db, w, {
        category: 'payments_units',
        channel: 'in_app',
        enabled: true,
      }),
    )
  })

  it('keeps the summary’s hour among 7, 8, 12 and 18, alone in its body, or stops it', async () => {
    const w = await kit.adviser()
    expect(
      value(await setPartnerPreference(kit.db, w, { dailySummaryHour: 8 })).dailySummaryHour,
    ).toBe(8)
    for (const body of [
      { dailySummaryHour: 9 },
      { dailySummaryHour: '8' },
      { dailySummaryHour: 8, category: 'security' },
    ])
      expect(refusal(await setPartnerPreference(kit.db, w, body))).toMatchObject({ status: 400 })
    expect(
      value(await setPartnerPreference(kit.db, w, { dailySummaryHour: null })).dailySummaryHour,
    ).toBeNull()
  })
})

describe('PAR-80 « Coordonnées vues par vos clients » and « Profil »', () => {
  it('saves an adviser’s phone and firm address, shown on the client’s adviser card', async () => {
    const w = await kit.adviser()
    const saved = value(
      await setPreferences(kit.db, w, {
        contactPhone: '+33 6 39 98 00 90',
        contactEmail: 'Conseil@Cabinet.example',
      }),
    )
    expect([saved.contactPhone, saved.contactEmail]).toEqual([
      '+33 6 39 98 00 90',
      'conseil@cabinet.example',
    ])
    expect(
      refusal(await setPreferences(kit.db, w, { contactPhone: 'appelez-moi', contactEmail: 'x' })),
    ).toMatchObject({ status: 400, fields: { contactPhone: 'phone', contactEmail: 'email' } })
    expect(
      refusal(
        await setPreferences(kit.db, await kit.client(), { contactPhone: '+33 6 39 98 00 90' }),
      ),
    ).toMatchObject({ status: 400, fields: { contactPhone: 'adviser_only' } })
    expect(
      refusal(await setPreferences(kit.db, w, { contactEmail: 'a@b.example?cc=x@y.example' })),
    ).toMatchObject({ status: 400, fields: { contactEmail: 'email' } })
    // The client's « Votre conseiller » reads them; staff read the sign-in address, no phone.
    const card = async (userId: string, audience: 'investor' | 'backoffice') =>
      (
        value(await getHolder(kit.db, await kit.rights(userId, audience), CLIENT_HOLDER)) as {
          referent: Record<string, unknown> | null
        }
      ).referent
    expect(await card(PEOPLE.client, 'investor')).toMatchObject({
      email: 'conseil@cabinet.example',
      phone: '+33 6 39 98 00 90',
    })
    const staff = await card(PEOPLE.middle, 'backoffice')
    expect([staff?.email === 'conseil@cabinet.example', 'phone' in (staff ?? {})]).toEqual([
      false,
      false,
    ])
    // The timeline says what changed, never the details typed.
    const logged = await kit.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, PEOPLE.adviser),
          eq(t.timelineEvent.action, 'user.preferences_changed'),
        ),
      )
    expect(JSON.stringify(logged).includes('cabinet.example')).toBe(false)
    expect(JSON.stringify(logged).includes('39 98 00 90')).toBe(false)
    // A blank field clears it: the sign-in address is shown again.
    const cleared = value(await setPreferences(kit.db, w, { contactEmail: '' }))
    expect(cleared.contactEmail).toBeNull()
    const signIn = value(await getPreferences(kit.db, w)).account?.email
    expect((await card(PEOPLE.client, 'investor'))?.email).toBe(signIn)
  })

  it('names the sign-in address, the firm and who holds them', async () => {
    const adviser = value(await getPreferences(kit.db, await kit.adviser())).account
    expect(adviser?.email).toMatch(/@/)
    expect(adviser?.firm?.role).toBe('adviser')
    expect(typeof adviser?.head === 'string' && adviser.head !== 'self').toBe(true)
    const head = value(await getPreferences(kit.db, await kit.as(ADMIN, 'partner'))).account
    expect(head?.head).toBe('self')
    expect(value(await getPreferences(kit.db, await kit.client())).account).toBeUndefined()
  })
})

describe('the daily summary (PAR-80, state 1)', () => {
  // Monday 30 November 2026, 08:20 in Paris; then Saturday 28.
  const MONDAY = new Date('2026-11-30T07:20:00Z')
  const SATURDAY = new Date('2026-11-28T07:20:00Z')

  it('reads the Paris hour and the working day', () => {
    expect(parisClock(MONDAY)).toEqual({ day: '2026-11-30', hour: 8, working: true })
    expect(parisClock(SATURDAY).working).toBe(false)
  })

  it('counts what waits, numbers only, for an adviser; never for an investor', async () => {
    const counts = value(await summaryOf(kit.db, (await kit.adviser()).rights))
    expect(Object.keys(counts).sort()).toEqual([
      'clientMessages',
      'requests',
      'subscriptions',
      'unread',
    ])
    expect(Object.values(counts).every((n) => Number.isInteger(n) && n >= 0)).toBe(true)
    expect(refusal(await summaryOf(kit.db, (await kit.client()).rights))).toMatchObject({
      status: 404,
    })
  })

  it('counts an order that waits on him, a request open to him and a line unread, exactly', async () => {
    const rights = (await kit.adviser()).rights
    const before = value(await summaryOf(kit.db, rights))
    const subscriptionId = randomUUID()
    await kit.db.insert(t.subscription).values({
      id: subscriptionId,
      reference: `SOUS-${subscriptionId.slice(0, 8)}`,
      holderId: CLIENT_HOLDER,
      fundId: seedId('fund', 'onevest-capital-europe-3'),
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      channel: 'advised',
      amount: 2_000_000,
      status: 'awaiting_adviser',
      ownerRole: 'adviser',
      ownerUserId: PEOPLE.adviser,
      initiatorUserId: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      adviserUserId: PEOPLE.adviser,
    })
    const ask = (status: 'open' | 'answered') => ({
      subscriptionId,
      subject: 'Pièce à fournir',
      addresseeUserId: PEOPLE.adviser,
      addresseeRole: 'adviser',
      createdBy: PEOPLE.middle,
      status,
    })
    // A reminder escalated to the firm shows in the menu, not among the orders to approve.
    await kit.db.insert(t.task).values({
      kind: 'reminder_escalation',
      subscriptionId,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
    })
    // One open request counts; an answered one does not.
    await kit.db.insert(t.request).values([ask('open'), ask('answered')])
    await kit.db.transaction(async (tx) =>
      notify(tx, await kit.middle(), [PEOPLE.adviser], {
        code: 'N2',
        subjectType: 'subscription',
        subjectId: subscriptionId,
        target: '/souscriptions',
      }),
    )
    const after = value(await summaryOf(kit.db, rights))
    expect([
      after.subscriptions - before.subscriptions,
      after.requests - before.requests,
      after.unread - before.unread,
    ]).toEqual([1, 1, 1])
  })

  it('queues one e-mail to each adviser due this hour of a working day, once a day', async () => {
    value(await setPartnerPreference(kit.db, await kit.adviser(), { dailySummaryHour: 8 }))
    const admin = await kit.as(PEOPLE.admin, 'backoffice', MONDAY)
    const before = await mails(PEOPLE.adviser, 'summary')
    expect(
      value(await runDailySummaries(kit.db, await kit.as(PEOPLE.admin, 'backoffice', SATURDAY)))
        .sent,
    ).toBe(0)
    expect(value(await runDailySummaries(kit.db, admin)).sent).toBeGreaterThanOrEqual(1)
    expect(await mails(PEOPLE.adviser, 'summary')).toBe(before + 1)
    expect(value(await runDailySummaries(kit.db, admin)).sent).toBe(0)
    const [row] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, PEOPLE.adviser),
          eq(t.outboxMessage.template, 'summary'),
        ),
      )
    // The e-mail says what `summaryOf` says.
    const said = value(await summaryOf(kit.db, (await kit.adviser()).rights))
    expect([
      row?.params?.subscriptions,
      row?.params?.requests,
      row?.params?.unread,
      row?.params?.client_messages,
    ]).toEqual([
      String(said.subscriptions),
      String(said.requests),
      String(said.unread),
      String(said.clientMessages),
    ])
    expect(Object.keys(row?.params ?? {}).sort()).toEqual([
      'client_messages',
      'locale',
      'name',
      'requests',
      'subscriptions',
      'unread',
    ])
    // Only an administrator runs it (the scheduler acts as one): no adviser, no other staff.
    expect(refusal(await runDailySummaries(kit.db, await kit.adviser()))).toMatchObject({
      status: 404,
    })
    expect(refusal(await runDailySummaries(kit.db, await kit.middle()))).toMatchObject({
      status: 404,
    })
  })
})

describe('the summary leaves at the hour chosen, once a day in Paris', () => {
  it('waits for the hour chosen, and still leaves the morning after an evening one', async () => {
    const w = await kit.adviser()
    value(await setPartnerPreference(kit.db, w, { dailySummaryHour: 18 }))
    const at = (iso: string) => kit.as(PEOPLE.admin, 'backoffice', new Date(iso))
    const mine = () => mails(PEOPLE.adviser, 'summary')
    const start = await mine()
    // Tuesday 1 December, 08:20 in Paris: not his hour.
    value(await runDailySummaries(kit.db, await at('2026-12-01T07:20:00Z')))
    expect(await mine()).toBe(start)
    // 18:05: his.
    value(await runDailySummaries(kit.db, await at('2026-12-01T17:05:00Z')))
    expect(await mine()).toBe(start + 1)
    // He moves it to 7: Wednesday at 07:05 it leaves, eleven hours after Tuesday's.
    value(await setPartnerPreference(kit.db, w, { dailySummaryHour: 7 }))
    value(await runDailySummaries(kit.db, await at('2026-12-02T06:05:00Z')))
    expect(await mine()).toBe(start + 2)
    value(await setPartnerPreference(kit.db, w, { dailySummaryHour: 8 }))
  })

  it('sends nothing to an adviser whose account is closed', async () => {
    value(
      await setPartnerPreference(kit.db, await kit.as(ADMIN, 'partner'), { dailySummaryHour: 12 }),
    )
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, ADMIN))
    const before = await mails(ADMIN, 'summary')
    // Thursday 3 December, 12:10 in Paris.
    value(
      await runDailySummaries(
        kit.db,
        await kit.as(PEOPLE.admin, 'backoffice', new Date('2026-12-03T11:10:00Z')),
      ),
    )
    expect(await mails(ADMIN, 'summary')).toBe(before)
    await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, ADMIN))
  })
})

describe('PAR-11: a line names its category, the client and the fund', () => {
  it('labels an adviser’s line from what it is about; an investor’s line gets none', async () => {
    const [sub] = await kit.db
      .select({ id: t.subscription.id, fundId: t.subscription.fundId })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, CLIENT_HOLDER))
      .limit(1)
    const [fund] = await kit.db
      .select({ name: t.fund.name })
      .from(t.fund)
      .where(eq(t.fund.id, sub?.fundId as string))
    const middle = await kit.middle()
    const ids = await kit.db.transaction((tx) =>
      notify(tx, middle, [PEOPLE.adviser, PEOPLE.client, OTHER_FIRM], {
        code: 'N6',
        subjectType: 'subscription',
        subjectId: sub?.id as string,
        target: '/souscriptions',
      }),
    )
    const find = async (rights: Awaited<ReturnType<Kit['adviser']>>['rights']) => {
      let cursor: string | null = null
      do {
        const page: { items: { id: string }[]; next: string | null } = value(
          await listNotifications(kit.db, rights, { cursor, limit: 100 }),
        )
        const found = page.items.find((n) => ids.includes(n.id))
        if (found) return found as unknown as Record<string, unknown>
        cursor = page.next
      } while (cursor)
      throw new Error('not listed')
    }
    const line = await find((await kit.adviser()).rights)
    expect(line.group).toBe('payments_units')
    expect(typeof line.client === 'string' && line.client.length > 0).toBe(true)
    expect(line.fund).toBe(fund?.name)
    const own = await find((await kit.client()).rights)
    expect('client' in own).toBe(false)
    // An adviser of another firm, outside her scope, reads the line without her name.
    const outside = await find((await kit.as(OTHER_FIRM, 'partner')).rights)
    expect([outside.group, outside.client]).toEqual(['payments_units', null])
  })
})

describe('« Nouveau » on a fund’s document (#327)', () => {
  it('says whether the reader opened the document, for the reader only', async () => {
    const [doc] = await kit.db
      .select({ id: t.document.id, fundId: t.document.fundId })
      .from(t.document)
      .where(eq(t.document.visibility, 'catalogue'))
      .limit(1)
    const fundId = doc?.fundId as string
    const opened = async (userId: string, audience: 'partner' | 'investor') => {
      const fund = value(
        await getFund(kit.db, (await kit.as(userId, audience)).rights, fundId),
      ) as { documents: unknown[] }
      const found = (fund.documents as { id: string; openedAt?: Date | null }[]).find(
        (d) => d.id === doc?.id,
      )
      return found?.openedAt != null
    }
    expect(await opened(PEOPLE.adviser, 'partner')).toBe(false)
    await kit.db.insert(t.documentAccess).values({
      documentId: doc?.id as string,
      userId: PEOPLE.adviser,
      purpose: 'download',
      expiresAt: new Date(Date.now() + 60_000),
    })
    expect(await opened(PEOPLE.adviser, 'partner')).toBe(true)
    expect(await opened(ADMIN, 'partner')).toBe(false)
  })
})

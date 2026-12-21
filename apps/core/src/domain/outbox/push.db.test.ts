import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PushMessage, PushService, PushTicket } from '../../push/expo'
import { loadRights } from '../access/authorize'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { expectedActions } from '../reads/expected'
import { shareClassId } from '../seed/funds'
import { act, createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { deliverPending } from './delivery'
import { makePushDeliver, readPushReceipts, tokenTag } from './push'
import {
  PUSHES_PER_DAY_PARAMETER,
  QUIET_HOURS_PARAMETER,
  REMINDERS_PARAMETER,
} from './push-parameters'

/**
 * #392: a push leaves from its outbox row through Expo, in the day only, reminders grouped,
 * under a daily cap; a token Apple no longer knows is dropped.
 */
const TOKEN = 'ExponentPushToken[pushdbtest0123456789]'
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const EN_N2 = 'An answer or a document is asked of you.'
const OTHER_TOKEN = 'ExponentPushToken[pushdbtestother01234]'
// Each case on a day of its own (sent rows cannot be removed, and the cap counts a day):
// 10 h in Paris, and 23 h for the night.
let DAY = new Date('2026-12-01T09:00:00Z')
let NIGHT = new Date('2026-12-01T22:00:00Z')

let kit: Kit
const clientRights = () =>
  loadRights(kit.db, { sessionId: 'push', userId: PEOPLE.client, audience: 'investor' }, DAY)
let device: string

/** A fake of Expo: what was sent, and the answer each send gets. */
function fakeExpo(answer?: (m: PushMessage) => PushTicket) {
  const sent: PushMessage[] = []
  const receipts: Record<string, PushTicket> = {}
  const service: PushService = {
    send: async (m) => {
      sent.push(m)
      return answer ? answer(m) : { status: 'ok', id: `tk-${sent.length - 1}` }
    },
    receipts: async (ids) =>
      Object.fromEntries(
        ids.filter((id) => id in receipts).map((id) => [id, receipts[id] as PushTicket]),
      ),
  }
  return { sent, receipts, service }
}

const push = async (
  code: string,
  at = DAY,
  target = '/notifications',
  to: { user?: string; device?: string; locale?: string } = {},
) => {
  const [row] = await kit.db
    .insert(t.outboxMessage)
    .values({
      channel: 'push',
      recipientUserId: to.user ?? PEOPLE.client,
      recipientAddress: to.device ?? device,
      template: `push.${code}`,
      sendingApp: 'mobile',
      params: { locale: to.locale ?? 'fr', code, target },
      createdAt: at,
    })
    .returning({ id: t.outboxMessage.id })
  return row?.id as string
}
const rowOf = async (id: string) =>
  (await kit.db.select().from(t.outboxMessage).where(eq(t.outboxMessage.id, id)))[0]
const setParameter = async (key: string, value: unknown) =>
  kit.db
    .insert(t.parameter)
    .values({ key, value })
    .onConflictDoUpdate({ target: t.parameter.key, set: { value } })

/** One run of the outbox at `at`, its pushes through `service`; the seed's e-mails are held. */
const run = (service: PushService | null, at: Date, limit = 500) => {
  const push = makePushDeliver(kit.db, service, () => at)
  return deliverPending(
    kit.db,
    async (row, batch) =>
      row.channel === 'push' ? push(row, batch) : { status: 'held', reason: 'not_a_push' },
    { now: at, limit },
  )
}
/** A live device of another account, seen this morning. */
const otherDevice = async (userId = PEOPLE.adviser) => {
  const [made] = await kit.db
    .insert(t.device)
    .values({ userId, platform: 'ios', pushToken: OTHER_TOKEN, lastSeenAt: DAY })
    .returning({ id: t.device.id })
  return made?.id as string
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

beforeEach(async () => {
  // Each case: the next day, no push left waiting, the house's defaults, and a live device of
  // its own seen this morning.
  await kit.db
    .update(t.outboxMessage)
    .set({ status: 'failed' })
    .where(and(eq(t.outboxMessage.channel, 'push'), eq(t.outboxMessage.status, 'pending')))
  await kit.db
    .delete(t.parameter)
    .where(inArray(t.parameter.key, [QUIET_HOURS_PARAMETER, REMINDERS_PARAMETER]))
  DAY = new Date(DAY.getTime() + 86_400_000)
  NIGHT = new Date(NIGHT.getTime() + 86_400_000)
  const [made] = await kit.db
    .insert(t.device)
    .values({ userId: PEOPLE.client, platform: 'ios', pushToken: TOKEN, lastSeenAt: DAY })
    .returning({ id: t.device.id })
  device = made?.id as string
})

describe('a push', () => {
  it('is held without the push service', async () => {
    const id = await push('N2')
    await run(null, DAY)
    expect((await rowOf(id))?.status).toBe('held')
  })

  it('leaves in the day with its notice’s line, the portal’s path and the badge', async () => {
    const expo = fakeExpo()
    const id = await push('N2', DAY, '/souscriptions/x')
    const report = await run(expo.service, DAY)
    expect(report.sent).toBe(1)
    const [m] = expo.sent
    expect(m?.to).toBe(TOKEN)
    expect(m?.title).toBe('1vest Démo')
    expect(m?.body).toBe('Une réponse ou un document vous est demandé.')
    expect(m?.data).toEqual({ path: '/souscriptions/x' })
    expect((await rowOf(id))?.providerMessageId).toBe(`expo:tk-0:${tokenTag(TOKEN)}`)
    // The badge is INV-10's count: one more order to complete is one more.
    const badge = m?.badge as number
    expect(badge).toBe(await expectedActions(kit.db, await clientRights(), DAY))
    const [order] = await kit.db
      .select()
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.holderId, CLIENT_HOLDER),
          inArray(t.subscription.status, [
            'under_review',
            'funded',
            'units_issued',
            'awaiting_adviser',
          ]),
        ),
      )
    if (!order) throw new Error('the seed has no settled order of client 1')
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_investor' })
      .where(eq(t.subscription.id, order.id))
    await push('N2', DAY, '/notifications', { locale: 'en' })
    await run(expo.service, DAY)
    await kit.db
      .update(t.subscription)
      .set({ status: order.status })
      .where(eq(t.subscription.id, order.id))
    expect([expo.sent[1]?.badge, expo.sent[1]?.title, expo.sent[1]?.body]).toEqual([
      badge + 1,
      '1vest Demo',
      EN_N2,
    ])
  })

  it('says a status change without an amount, a fund or a document, and opens its order', async () => {
    // The adviser sends an order to the client (a real change of status, through the service):
    // the client's phone gets the push `notify` wrote. Written and sent on the case's morning,
    // when its phone is seen, never on the wall clock: past that day a demonstration profile's
    // phone counts as away (`DEMO_DEVICE_HOURS`), and at night the push would wait.
    const adviser = await kit.as(PEOPLE.adviser, 'partner', DAY)
    const draft = value(
      await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, adviser, draft.id, 'send_to_client'))
    const [row] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.channel, 'push'),
          eq(t.outboxMessage.recipientAddress, device),
          eq(t.outboxMessage.status, 'pending'),
        ),
      )
    if (!row) throw new Error('no push written for the order sent to the client')
    const expo = fakeExpo()
    await run(expo.service, DAY)
    const [m] = expo.sent
    expect(m?.data).toEqual({ path: `/subscriptions/${draft.id}` })
    const [fund] = await kit.db.select().from(t.fund).where(eq(t.fund.id, draft.fundId))
    const said = `${m?.title} ${m?.body}`
    // The brand's own name holds a digit.
    expect(said.length > 0 && !/\d/.test(said.replaceAll('1vest', ''))).toBe(true)
    expect(said.includes(fund?.name as string)).toBe(false)
    expect(said.includes('VCE')).toBe(false)
  })

  it('waits for the end of the night, not counted as an attempt', async () => {
    const expo = fakeExpo()
    const id = await push('N2', NIGHT)
    const report = await run(expo.service, NIGHT)
    expect(report.deferred).toBe(1)
    expect(expo.sent.length).toBe(0)
    const row = await rowOf(id)
    expect([row?.status, row?.attempts, row?.notBefore?.getTime()]).toEqual([
      'pending',
      0,
      NIGHT.getTime() + 9 * 3_600_000,
    ])
    // The house's hours, changed by BO-94, are the ones read.
    await setParameter(QUIET_HOURS_PARAMETER, { from: 0, to: 6 })
    await kit.db.update(t.outboxMessage).set({ notBefore: null }).where(eq(t.outboxMessage.id, id))
    await run(expo.service, NIGHT)
    expect((await rowOf(id))?.status).toBe('sent')
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, QUIET_HOURS_PARAMETER))
  })

  it('groups the reminders of one phone, once a day, with those its run claimed', async () => {
    const expo = fakeExpo()
    const ids = [await push('N12'), await push('N12'), await push('N12')]
    const other = await push('N2')
    // Another account's phone keeps its own reminder.
    const theirs = await otherDevice()
    const their = await push('N12', DAY, '/x', { user: PEOPLE.adviser, device: theirs })
    await run(expo.service, DAY)
    expect(expo.sent.map((m) => [m.to, m.body, m.data.path]).sort()).toEqual([
      [TOKEN, '3 actions vous attendent.', '/'],
      [TOKEN, 'Une réponse ou un document vous est demandé.', '/notifications'],
      [OTHER_TOKEN, 'Une action vous attend toujours.', '/x'],
    ])
    const rows = await Promise.all(ids.map(rowOf))
    expect(rows.every((r) => r?.status === 'sent')).toBe(true)
    expect(rows.filter((r) => r?.providerMessageId?.startsWith('grouped:')).length).toBe(2)
    expect((await rowOf(other))?.status).toBe('sent')
    expect((await rowOf(their))?.providerMessageId?.startsWith('expo:')).toBe(true)

    // A later reminder the same day waits for the next morning, 8 h in Paris.
    const later = new Date(DAY.getTime() + 3_600_000)
    const next = await push('N12', later)
    await run(expo.service, later)
    expect(expo.sent.length).toBe(3)
    const waiting = await rowOf(next)
    expect([waiting?.status, waiting?.attempts, waiting?.notBefore?.getTime()]).toEqual([
      'pending',
      0,
      DAY.getTime() + 22 * 3_600_000,
    ])
    // BO-94 « each »: every reminder leaves at once.
    await setParameter(REMINDERS_PARAMETER, 'each')
    await kit.db
      .update(t.outboxMessage)
      .set({ notBefore: null })
      .where(eq(t.outboxMessage.id, next))
    await run(expo.service, later)
    expect(expo.sent.length).toBe(4)
  })

  it('never groups a reminder another run has claimed', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const slow = fakeExpo()
    const sendSlow = slow.service.send
    slow.service.send = async (m) => {
      await held
      return sendSlow(m)
    }
    const first = await push('N12')
    const second = await push('N12', new Date(DAY.getTime() + 1_000))
    // Run B claims the first reminder only, and waits inside Expo; run A claims the second.
    const b = run(slow.service, new Date(DAY.getTime() + 2_000), 1)
    await new Promise((resolve) => setTimeout(resolve, 200))
    const fast = fakeExpo()
    await run(fast.service, new Date(DAY.getTime() + 2_000))
    release()
    await b
    expect([...slow.sent, ...fast.sent].map((m) => m.body)).toEqual([
      'Une action vous attend toujours.',
      'Une action vous attend toujours.',
    ])
    for (const id of [first, second]) {
      expect((await rowOf(id))?.providerMessageId?.startsWith('expo:')).toBe(true)
    }
  })

  it('stops at the daily cap per user', async () => {
    await setLimit(kit.db, PUSHES_PER_DAY_PARAMETER, 1)
    // Another account's push of the day counts for that account only.
    await kit.db.insert(t.outboxMessage).values({
      channel: 'push',
      recipientUserId: PEOPLE.adviser,
      recipientAddress: await otherDevice(),
      template: 'push.N2',
      sendingApp: 'mobile',
      params: { locale: 'fr', code: 'N2' },
      status: 'sent',
      sentAt: DAY,
      providerMessageId: 'expo:tk-other:0000',
      createdAt: DAY,
    })
    const expo = fakeExpo()
    const first = await push('N2')
    // Claimed in the order they were written.
    const second = await push('N3', new Date(DAY.getTime() + 1_000))
    await run(expo.service, new Date(DAY.getTime() + 2_000))
    expect(expo.sent.length).toBe(1)
    expect((await rowOf(first))?.status).toBe('sent')
    expect([(await rowOf(second))?.status, (await rowOf(second))?.lastError]).toEqual([
      'failed',
      'daily_cap',
    ])
    // Counted over all of the user's phones: their other phone is past the cap too.
    const tablet = await otherDevice(PEOPLE.client)
    const third = await push('N2', new Date(DAY.getTime() + 3_000), '/x', { device: tablet })
    await run(expo.service, new Date(DAY.getTime() + 4_000))
    expect([expo.sent.length, (await rowOf(third))?.lastError]).toEqual([1, 'daily_cap'])
    await setLimit(kit.db, PUSHES_PER_DAY_PARAMETER, null)
  })

  it('goes only to a live device of its user that holds a token', async () => {
    const expo = fakeExpo()
    // Another account's phone, named on a row of this user: never.
    const stranger = await push('N2', DAY, '/', { device: await otherDevice() })
    await kit.db.update(t.device).set({ revokedAt: DAY }).where(eq(t.device.id, device))
    const id = await push('N2')
    await run(expo.service, DAY)
    expect(expo.sent.length).toBe(0)
    expect((await rowOf(id))?.lastError).toBe('no_device')
    expect((await rowOf(stranger))?.lastError).toBe('no_device')
  })

  it('goes to a demo profile’s phone only when it was seen within the day', async () => {
    const expo = fakeExpo()
    await kit.db
      .update(t.device)
      .set({ lastSeenAt: new Date(DAY.getTime() - 25 * 3_600_000) })
      .where(eq(t.device.id, device))
    const id = await push('N2')
    await run(expo.service, DAY)
    expect(expo.sent.length).toBe(0)
    expect((await rowOf(id))?.lastError).toBe('demo_device_away')
  })

  it('drops the token Apple no longer knows, on the ticket or on its receipt', async () => {
    const refused = fakeExpo(() => ({ status: 'error', details: { error: 'DeviceNotRegistered' } }))
    const id = await push('N2')
    await run(refused.service, DAY)
    expect((await rowOf(id))?.lastError).toBe('device_not_registered')
    const [gone] = await kit.db.select().from(t.device).where(eq(t.device.id, device))
    expect(gone?.pushToken).toBe(null)
    // Sent, then its receipt read a quarter of an hour later: once.
    await kit.db.update(t.device).set({ pushToken: TOKEN }).where(eq(t.device.id, device))
    const expo = fakeExpo()
    const later = await push('N3')
    await run(expo.service, DAY)
    expect((await rowOf(later))?.providerMessageId).toBe(`expo:tk-0:${tokenTag(TOKEN)}`)
    const at = (minutes: number) => new Date(DAY.getTime() + minutes * 60_000)
    expo.receipts['tk-0'] = { status: 'ok' }
    expect(await readPushReceipts(kit.db, expo.service, at(5))).toEqual({ read: 0, forgotten: 0 })
    expect(await readPushReceipts(kit.db, expo.service, at(20))).toEqual({ read: 1, forgotten: 0 })
    expect(await readPushReceipts(kit.db, expo.service, at(25))).toEqual({ read: 0, forgotten: 0 })
    // Refused on its receipt: the token it went to is dropped, a newer one never.
    const third = await push('N2')
    await run(expo.service, DAY)
    expect((await rowOf(third))?.providerMessageId).toBe(`expo:tk-1:${tokenTag(TOKEN)}`)
    expo.receipts['tk-1'] = { status: 'error', details: { error: 'DeviceNotRegistered' } }
    const NEWER = 'ExponentPushToken[pushdbtestnewer0123]'
    await kit.db.update(t.device).set({ pushToken: NEWER }).where(eq(t.device.id, device))
    expect(await readPushReceipts(kit.db, expo.service, at(30))).toEqual({ read: 0, forgotten: 0 })
    expect(
      (await kit.db.select().from(t.device).where(eq(t.device.id, device)))[0]?.pushToken,
    ).toBe(NEWER)
    await kit.db.update(t.device).set({ pushToken: TOKEN }).where(eq(t.device.id, device))
    expect(await readPushReceipts(kit.db, expo.service, at(35))).toEqual({ read: 1, forgotten: 1 })
    expect(
      (await kit.db.select().from(t.device).where(eq(t.device.id, device)))[0]?.pushToken,
    ).toBe(null)
  })

  it('asks no receipt for a ticket Expo gave no usable id', async () => {
    const expo = fakeExpo(() => ({ status: 'ok' }))
    const asked: string[][] = []
    const receipts = expo.service.receipts
    expo.service.receipts = async (ids) => {
      asked.push(ids)
      return receipts(ids)
    }
    const id = await push('N2')
    await run(expo.service, DAY)
    expect((await rowOf(id))?.providerMessageId).toBe(`expo:none:${tokenTag(TOKEN)}`)
    const later = new Date(DAY.getTime() + 20 * 60_000)
    expect(await readPushReceipts(kit.db, expo.service, later)).toEqual({ read: 0, forgotten: 0 })
    expect(asked).toEqual([])
  })

  it('is tried again when Expo says too many, and given up on another error', async () => {
    const busy = fakeExpo(() => ({ status: 'error', details: { error: 'MessageRateExceeded' } }))
    const id = await push('N2')
    const report = await run(busy.service, DAY)
    expect(report.retried).toBe(1)
    expect([(await rowOf(id))?.status, (await rowOf(id))?.lastError]).toEqual([
      'pending',
      'expo_message_rate_exceeded',
    ])
    const wrong = fakeExpo(() => ({ status: 'error', details: { error: 'InvalidCredentials' } }))
    const other = await push('N3')
    await run(wrong.service, DAY)
    expect([(await rowOf(other))?.status, (await rowOf(other))?.lastError]).toEqual([
      'failed',
      'expo_invalid_credentials',
    ])
  })
})

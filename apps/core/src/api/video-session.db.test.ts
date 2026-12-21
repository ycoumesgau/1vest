import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readTurnToken, type VideoRooms } from '../domain/assistant/video'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import { seedId } from '../domain/seed/ids'
import { useVideoRooms } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * #395, point 1: the investor opens a video session; `core` opens the room through LiveKit (a
 * fake here) and hands the worker a turn token bound to the user, the conversation and the room.
 */
const SECRET = 's'.repeat(40)
const ROUTE = '[audience]/assistant/video-sessions'
const client = seedId('user', 'client-1')

type Opened = Parameters<VideoRooms['open']>[0]
function fakeRooms(fail = false) {
  const opened: Opened[] = []
  const closed: string[] = []
  const rooms: VideoRooms = {
    url: 'wss://video.example.test',
    open: async (request) => {
      if (fail) throw new Error('livekit down')
      opened.push(request)
      return { token: `participant-${opened.length}` }
    },
    close: async (room) => {
      closed.push(room)
    },
  }
  return { rooms, opened, closed }
}

let kit: RouteKit
let investor: string
let lp: string

beforeAll(async () => {
  kit = await openRoutes()
  investor = await kit.signIn('client1', 'investor')
  lp = await kit.signIn('lp2-admin', 'investor')
  // These cases count an account's cap; the day's ceiling over all visitors (6) is held by
  // `domain/demo/visitors.db.test.ts`, so here it is out of reach.
  await setLimit(kit.db, 'demo.video_sessions_ceiling_per_day', 1000)
}, 120_000)
afterAll(async () => {
  useVideoRooms(undefined)
  await kit?.close()
})
const CAP = 'demo.video_sessions_per_day'
const setCap = (value: number) => setLimit(kit.db, CAP, value)
/** The sessions an account opened today (the timeline is append-only: rows stay). */
const openedBy = async (userId: string) =>
  (
    await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'assistant.video_session_opened'),
          eq(t.timelineEvent.actorUserId, userId),
        ),
      )
  ).length

beforeEach(async () => {
  // Room enough for each case but the cap's own.
  await setCap(50)
})

const open = (token: string, body: unknown, audience = 'investor') =>
  kit.call('POST', ROUTE, { audience }, { token, body })

const openedRows = (conversationId: string) =>
  kit.db
    .select()
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, conversationId),
        eq(t.timelineEvent.action, 'assistant.video_session_opened'),
      ),
    )

describe('a video session (#395)', () => {
  it('opens a room for the investor, in a new conversation of theirs', async () => {
    const fake = fakeRooms()
    useVideoRooms(fake.rooms)
    const answer = await open(investor, { locale: 'en' })
    expect(answer.status).toBe(201)
    const { url, token, room, conversationId, endsAt } = answer.body as Record<string, string>
    expect([url, token]).toEqual(['wss://video.example.test', 'participant-1'])
    expect(room).toMatch(/^video-[0-9a-f-]{36}$/)
    expect(Object.keys(answer.body).sort()).toEqual([
      'conversationId',
      'endsAt',
      'room',
      'token',
      'url',
    ])
    const [conversation] = await kit.db
      .select()
      .from(t.aiConversation)
      .where(eq(t.aiConversation.id, conversationId as string))
    expect([conversation?.userId, conversation?.channel]).toEqual([client, 'video'])
    // At the latest a minute to join, then five minutes (the worker's ceiling).
    const length = new Date(endsAt as string).getTime() - Date.now()
    expect(length > 350_000 && length <= 360_000).toBe(true)

    // What LiveKit was asked: this room, an opaque identity, the locale, the worker's metadata.
    const [asked] = fake.opened
    expect([asked?.room, asked?.locale, asked?.joinSeconds]).toEqual([room, 'en', 60])
    expect(asked?.identity).toMatch(/^visitor-[0-9a-f]{16}$/)
    const metadata = JSON.parse(asked?.metadata as string)
    expect(Object.keys(metadata).sort()).toEqual(['conversationId', 'turnToken'])
    expect(metadata.conversationId).toBe(conversationId)
    const claims = readTurnToken(SECRET, metadata.turnToken, new Date())
    expect([claims?.userId, claims?.conversationId, claims?.room]).toEqual([
      client,
      conversationId,
      room,
    ])
    // The turn token outlives the latest end by a minute, no more.
    const margin = (claims?.expiresAt.getTime() ?? 0) - new Date(endsAt as string).getTime()
    expect(margin > 59_000 && margin <= 60_000).toBe(true)
    expect(readTurnToken('t'.repeat(40), metadata.turnToken, new Date())).toBe(null)

    // One staff-only row, what the cap counts; the conversation's start, staff-only too.
    const rows = await openedRows(conversationId as string)
    expect(rows.map((r) => [r.actorUserId, r.visibleToClient, r.after?.room])).toEqual([
      [client, 'no', room],
    ])
    const started = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, conversationId as string),
          eq(t.timelineEvent.action, 'assistant.conversation_started'),
        ),
      )
    expect(started.map((r) => r.visibleToClient)).toEqual(['no'])
  })

  it('carries on a conversation of the caller, never another user’s', async () => {
    const fake = fakeRooms()
    useVideoRooms(fake.rooms)
    const first = await open(investor, { locale: 'fr' })
    const conversationId = first.body.conversationId as string
    const again = await open(investor, { locale: 'fr', conversationId })
    expect([again.status, again.body.conversationId]).toEqual([201, conversationId])
    expect(again.body.room === first.body.room).toBe(false)
    expect((await openedRows(conversationId)).length).toBe(2)

    // Another investor's, an unknown one, or an expired one: 404, and no room is opened.
    const before = fake.opened.length
    expect((await open(lp, { locale: 'fr', conversationId })).status).toBe(404)
    const unknown = '00000000-0000-4000-8000-000000000000'
    expect((await open(investor, { locale: 'fr', conversationId: unknown })).status).toBe(404)
    await kit.db
      .update(t.aiConversation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.aiConversation.id, conversationId))
    expect((await open(investor, { locale: 'fr', conversationId })).status).toBe(404)
    expect(fake.opened.length).toBe(before)

    // Ended while its room was being opened: 404, and the room is deleted.
    const [made] = await kit.db
      .insert(t.aiConversation)
      .values({ userId: client, channel: 'video', expiresAt: new Date(Date.now() + 86_400_000) })
      .returning({ id: t.aiConversation.id })
    const live = made?.id as string
    const ending = fakeRooms()
    const opening = ending.rooms.open
    ending.rooms.open = async (request) => {
      await kit.db
        .update(t.aiConversation)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(t.aiConversation.id, live))
      return opening(request)
    }
    useVideoRooms(ending.rooms)
    expect((await open(investor, { locale: 'fr', conversationId: live })).status).toBe(404)
    expect(ending.closed).toEqual(ending.opened.map((o) => o.room))
    expect(ending.closed.length).toBe(1)
  })

  it('refuses another audience, a wrong locale or a wrong id', async () => {
    const fake = fakeRooms()
    useVideoRooms(fake.rooms)
    const adviser = await kit.signIn('cgp-conseillere', 'partner')
    const middle = await kit.signIn('bo-middle', 'backoffice')
    expect((await open(adviser, { locale: 'fr' }, 'partner')).status).toBe(404)
    expect((await open(middle, { locale: 'fr' }, 'backoffice')).status).toBe(404)
    for (const locale of [undefined, 'de', 'FR', 3]) {
      const refused = await open(investor, { locale })
      expect([refused.status, refused.body.fields]).toEqual([400, { locale: 'invalid' }])
    }
    const wrongId = await open(investor, { locale: 'fr', conversationId: 'abc' })
    expect([wrongId.status, wrongId.body.fields]).toEqual([400, { conversationId: 'invalid' }])
    expect(fake.opened.length).toBe(0)
    // Without a session, before any database.
    expect((await kit.call('POST', ROUTE, { audience: 'investor' }, { body: {} })).status).toBe(401)
  })

  it('opens two sessions a day per account by default, a house parameter', async () => {
    const fake = fakeRooms()
    useVideoRooms(fake.rooms)
    await setLimit(kit.db, CAP, null)
    const lpUser = seedId('user', 'lp2-admin')
    // The default, 2, counts what the account opened today in the cases before.
    const already = await openedBy(client)
    for (let i = already; i < 2; i++)
      expect((await open(investor, { locale: 'fr' })).status).toBe(201)
    const roomsBefore = fake.opened.length
    const past = await open(investor, { locale: 'fr' })
    expect([past.status, past.body]).toEqual([
      429,
      { error: 'daily_cap', feature: 'video_sessions' },
    ])
    // Past the cap, no room is opened, so no worker is dispatched.
    expect(fake.opened.length).toBe(roomsBefore)
    expect(await openedBy(client)).toBe(Math.max(already, 2))
    // Another account counts its own.
    expect(await openedBy(lpUser)).toBe(0)
    expect((await open(lp, { locale: 'fr' })).status).toBe(201)
    await setCap(Math.max(already, 2) + 1)
    expect((await open(investor, { locale: 'fr' })).status).toBe(201)
    expect((await open(investor, { locale: 'fr' })).status).toBe(429)
  })

  it('lets no burst pass the cap: the second room is closed', async () => {
    const fake = fakeRooms()
    // Both requests pass the first check, then wait for each other inside LiveKit.
    let release: () => void = () => undefined
    const both = new Promise<void>((resolve) => {
      release = resolve
    })
    let waiting = 0
    const open2 = fake.rooms.open
    fake.rooms.open = async (request) => {
      waiting++
      if (waiting === 2) release()
      await both
      return open2(request)
    }
    useVideoRooms(fake.rooms)
    await setCap((await openedBy(client)) + 1)
    const answers = await Promise.all([
      open(investor, { locale: 'fr' }),
      open(investor, { locale: 'fr' }),
    ])
    expect(answers.map((a) => a.status).sort()).toEqual([201, 429])
    expect(fake.opened.length).toBe(2)
    const refused = fake.opened.find(
      (o) => o.room !== answers.find((a) => a.status === 201)?.body.room,
    )
    expect(fake.closed).toEqual([refused?.room])
  })

  it('closes the room when LiveKit’s answer is lost, or when the write fails', async () => {
    const before = await openedBy(client)
    // Created on LiveKit, then the answer lost: 503, and the room is deleted.
    const lost = fakeRooms()
    const opening = lost.rooms.open
    lost.rooms.open = async (request) => {
      await opening(request)
      throw new Error('timeout')
    }
    useVideoRooms(lost.rooms)
    const answer = await open(investor, { locale: 'fr' })
    expect([answer.status, answer.body]).toEqual([503, { error: 'video_unavailable' }])
    expect(lost.closed).toEqual(lost.opened.map((o) => o.room))
    expect(lost.closed.length).toBe(1)
    // The write throws (here, the conversation's id taken meanwhile): the room is deleted too.
    const failing = fakeRooms()
    const open2 = failing.rooms.open
    failing.rooms.open = async (request) => {
      const { conversationId } = JSON.parse(request.metadata)
      await kit.db.insert(t.aiConversation).values({ id: conversationId, userId: client })
      return open2(request)
    }
    useVideoRooms(failing.rooms)
    await expect(open(investor, { locale: 'fr' })).rejects.toThrow()
    expect(failing.closed).toEqual(failing.opened.map((o) => o.room))
    expect(failing.closed.length).toBe(1)
    expect(await openedBy(client)).toBe(before)
  })

  it('answers 503 without LiveKit, and counts nothing', async () => {
    const before = await openedBy(client)
    useVideoRooms(null)
    const none = await open(investor, { locale: 'fr' })
    expect([none.status, none.body]).toEqual([503, { error: 'video_unavailable' }])
    const down = fakeRooms(true)
    useVideoRooms(down.rooms)
    const failed = await open(investor, { locale: 'fr' })
    expect([failed.status, failed.body]).toEqual([503, { error: 'video_unavailable' }])
    expect(await openedBy(client)).toBe(before)
  })
})

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { digest, sameDigest } from '../auth/secrets'
import type { Session } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { CAPS, capReached, dailyCap } from '../demo/caps'
import { atomically, invalid, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer } from '../write'
import { ownConversation, startConversation } from './conversations'

/**
 * INV-91, the video session with the assistant (`2026-12-01-video-assistant.md`, #395): `core`
 * opens a LiveKit room for the signed-in investor, dispatches the worker to it, and hands the
 * portal a token for that room only. The worker hears and speaks; each turn comes back to
 * `core`'s assistant with the turn token minted here, so the worker holds no right of its own.
 */

/** The worker's name, as it registers with LiveKit (`agents/video-assistant`). */
export const VIDEO_AGENT = 'video-assistant'
/**
 * Five minutes at most: the owner's choice on #374 (`2026-12-01-video-assistant.md`), the
 * worker's `VIDEO_SESSION_SECONDS` ceiling; the worker's own clock closes the session.
 */
export const VIDEO_SESSION_SECONDS = 300
/**
 * The participant token lets the visitor join within this time (its TTL): the portal joins as
 * soon as the room is opened, and a late join would leave the visitor's last turns past the
 * turn token's end.
 */
export const VIDEO_JOIN_SECONDS = 60
/** The turn token outlives the latest end by this much, for a turn said at its last second. */
export const TURN_TOKEN_MARGIN_SECONDS = 60
/** A room opened for a user; the worker's stub answers only in `video-test-…` rooms. */
export const ROOM_PREFIX = 'video-'

export type VideoLocale = 'fr' | 'en'

/** What `core` asks of LiveKit (`video/livekit.ts`); null when its keys are not set. */
export type VideoRooms = {
  /** The project's address the portal connects to (`wss://…`). */
  url: string
  /**
   * Creates the room with the worker dispatched to it, its metadata given to the worker only,
   * and answers a participant token for that room: join, publish the microphone, subscribe.
   */
  open: (request: {
    room: string
    identity: string
    locale: VideoLocale
    metadata: string
    joinSeconds: number
  }) => Promise<{ token: string }>
  /** Deletes a room opened for a session that was then refused. */
  close: (room: string) => Promise<void>
}

/** LiveKit is not configured on this deployment, or did not answer: 503 `video_unavailable`. */
export class VideoUnavailable extends Error {
  constructor() {
    super('video_unavailable')
    this.name = 'VideoUnavailable'
  }
}

export type VideoSession = {
  url: string
  token: string
  room: string
  conversationId: string
  endsAt: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** A room `core` opened, never the worker's `video-test-…` rooms. */
const ROOM = /^video-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const LOCALES: readonly unknown[] = ['fr', 'en']

/** The turn token's claims: one user, one conversation, one room, an end. */
export type TurnClaims = { userId: string; conversationId: string; room: string; expiresAt: Date }

const TURN_TOKEN = /^vt1\.([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/

/**
 * The credential the worker presents on each turn (#395, point 2): `vt1.<claims>.<mac>`, the
 * claims in base64url JSON, the mac a keyed digest of them (`AUTH_SECRET`, purpose
 * `video_turn`). It grants only the assistant's turns of that conversation, as that user; the
 * turn route also asks the worker's own secret, since this token travels in LiveKit's dispatch
 * metadata.
 */
export function mintTurnToken(secret: string, claims: TurnClaims): string {
  const body = Buffer.from(
    JSON.stringify({
      u: claims.userId,
      c: claims.conversationId,
      r: claims.room,
      e: Math.floor(claims.expiresAt.getTime() / 1000),
    }),
  ).toString('base64url')
  return `vt1.${body}.${digest(secret, 'video_turn', body)}`
}

/** The claims of a turn token minted here and not past its end; null otherwise. */
export function readTurnToken(secret: string, token: unknown, now: Date): TurnClaims | null {
  if (typeof token !== 'string') return null
  const parts = TURN_TOKEN.exec(token)
  if (!parts) return null
  const [, body, mac] = parts as unknown as [string, string, string]
  if (!sameDigest(mac, digest(secret, 'video_turn', body))) return null
  let raw: unknown
  try {
    raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  const c = raw as { u?: unknown; c?: unknown; r?: unknown; e?: unknown }
  if (
    typeof c.u !== 'string' ||
    !UUID.test(c.u) ||
    typeof c.c !== 'string' ||
    !UUID.test(c.c) ||
    typeof c.r !== 'string' ||
    !ROOM.test(c.r) ||
    typeof c.e !== 'number' ||
    !Number.isInteger(c.e)
  ) {
    return null
  }
  const expiresAt = new Date(c.e * 1000)
  if (expiresAt.getTime() <= now.getTime()) return null
  return { userId: c.u, conversationId: c.c, room: c.r, expiresAt }
}

/** The header the worker gives its own secret in (`VIDEO_WORKER_SECRET`, #395 point 2). */
export const WORKER_SECRET_HEADER = 'x-video-worker-secret'
/** The worker's secret is long enough not to be guessed, as `AUTH_SECRET`. */
const MIN_WORKER_SECRET = 32

/** A turn token as the worker sends it, `Authorization: Bearer vt1.…`; null for any other. */
export function turnBearer(header: string | null): string | null {
  const match = /^Bearer\s+(vt1\.[A-Za-z0-9_.-]{1,700})$/.exec(header ?? '')
  return match?.[1] ?? null
}

const sameSecret = (given: string, expected: string) =>
  timingSafeEqual(
    createHash('sha256').update(given).digest(),
    createHash('sha256').update(expected).digest(),
  )

/**
 * The worker's turn (#395, point 2): the session of the turn token's user, for the conversation
 * the token names only, when the worker also gives its own secret and the user is not disabled.
 * Null otherwise, and while `VIDEO_WORKER_SECRET` is not set: the route answers 401. It reaches
 * the investor's rights only, never a staff or service right.
 */
export async function videoTurnSession(
  db: Database,
  input: {
    token: string
    workerSecret: string | null
    expectedWorkerSecret: string | undefined
    conversationId: string
  },
  secret: string,
  now: Date,
): Promise<Session | null> {
  const expected = input.expectedWorkerSecret?.trim()
  if (!expected || expected.length < MIN_WORKER_SECRET) return null
  if (!input.workerSecret || !sameSecret(input.workerSecret, expected)) return null
  const claims = readTurnToken(secret, input.token, now)
  if (!claims || claims.conversationId !== input.conversationId) return null
  const [user] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.id, claims.userId), isNull(t.appUser.disabledAt)))
  if (!user) return null
  // A session opened for that room, by that user: the token of a refused opening serves nothing.
  const [opened] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, VIDEO_SESSION_OPENED),
        eq(t.timelineEvent.subjectId, claims.conversationId),
        eq(t.timelineEvent.actorUserId, user.id),
        sql`${t.timelineEvent.after}->>'room' = ${claims.room}`,
      ),
    )
    .limit(1)
  if (!opened) return null
  return { sessionId: 'video-turn', userId: user.id, audience: 'investor' }
}

/** The timeline row of an opened session: what the `video_sessions` cap counts. */
export const VIDEO_SESSION_OPENED = CAPS.video_sessions.action

/**
 * A room `core` gives up: deleted, and named in the log when LiveKit refuses, since its worker
 * would wait in it until LiveKit closes it (#408). The room's name only, never a token.
 */
async function closeRoom(rooms: VideoRooms, room: string) {
  await rooms.close(room).catch(() => {
    console.warn(`video: room ${room} not deleted`)
  })
}

/**
 * `POST /v1/investor/assistant/video-sessions` `{ conversationId?, locale }`: a room for this
 * user, in a conversation of theirs or a new one. Answers `{ url, token, room, conversationId,
 * endsAt }`; 429 `daily_cap` past the day's sessions; throws `VideoUnavailable` without LiveKit.
 */
export async function openVideoSession(
  db: Database,
  w: Writer,
  input: { conversationId?: unknown; locale?: unknown },
  rooms: VideoRooms | null,
  secret: string,
): Promise<Outcome<VideoSession>> {
  if (w.rights.audience !== 'investor') return notFound()
  const wrong: Record<string, string> = {}
  if (!LOCALES.includes(input.locale)) wrong.locale = 'invalid'
  const given = input.conversationId
  if (given !== undefined && given !== null && (typeof given !== 'string' || !UUID.test(given)))
    wrong.conversationId = 'invalid'
  if (Object.keys(wrong).length > 0) return invalid(wrong)
  const locale = input.locale as VideoLocale
  const existing = typeof given === 'string' ? given : null
  if (existing && !(await ownConversation(db, w, existing))) return notFound()
  if (!rooms) throw new VideoUnavailable()
  if (await capReached(db, w.rights.userId, 'video_sessions', w.now)) {
    return dailyCap('video_sessions')
  }

  const conversationId = existing ?? randomUUID()
  const room = `${ROOM_PREFIX}${randomUUID()}`
  // The latest end: joined at the last moment allowed, then the whole session.
  const endsAt = new Date(w.now.getTime() + (VIDEO_JOIN_SECONDS + VIDEO_SESSION_SECONDS) * 1000)
  const turnToken = mintTurnToken(secret, {
    userId: w.rights.userId,
    conversationId,
    room,
    expiresAt: new Date(endsAt.getTime() + TURN_TOKEN_MARGIN_SECONDS * 1000),
  })
  let token: string
  try {
    ;({ token } = await rooms.open({
      room,
      // Opaque: never the user's id, e-mail or name, which the room's other participants read.
      identity: `visitor-${randomBytes(8).toString('hex')}`,
      locale,
      metadata: JSON.stringify({ conversationId, turnToken }),
      joinSeconds: VIDEO_JOIN_SECONDS,
    }))
  } catch {
    // The room may exist although the answer was lost: never leave it, its worker dispatched.
    await closeRoom(rooms, room)
    throw new VideoUnavailable()
  }
  try {
    const written = await atomically<null>(db, async (tx) => {
      // Again under the chain's lock, where the row is written: a burst cannot pass the cap.
      if (await capReached(tx as unknown as Database, w.rights.userId, 'video_sessions', w.now)) {
        return dailyCap('video_sessions')
      }
      if (existing) {
        // Ended or taken away while the room was being opened.
        if (!(await ownConversation(tx, w, existing))) return notFound()
      } else {
        await startConversation(tx, w, { channel: 'video', id: conversationId })
      }
      await record(tx, w, {
        subjectType: 'ai_conversation',
        subjectId: conversationId,
        action: VIDEO_SESSION_OPENED,
        after: { room, locale, endsAt: endsAt.toISOString() },
        staffOnly: true,
      })
      return ok(null)
    })
    if (!written.ok) {
      await closeRoom(rooms, room)
      return written
    }
  } catch (error) {
    await closeRoom(rooms, room)
    throw error
  }
  return ok({ url: rooms.url, token, room, conversationId, endsAt: endsAt.toISOString() })
}

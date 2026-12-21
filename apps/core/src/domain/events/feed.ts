import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Locale } from '@1vest/i18n'
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm'
import { loadRights, type Rights } from '../access/authorize'
import { digest as keyed } from '../auth/secrets'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok, tooMany } from '../outcome'
import { record, type Tx, write, writer } from '../write'
import { type CalendarItem, listCalendar } from './calendar'
import {
  type FeedAudience,
  type FeedPreview,
  feedFile,
  feedItems,
  parisDay,
  previewOf,
} from './feed-ics'

/**
 * « Ajouter à mon agenda » (INV-27, PAR-27; #101; `docs/adr/2026-12-02-calendar-feed.md`).
 *
 * - A person has at most one live feed. Its token is its nonce and the nonce's HMAC under a key
 *   from `AUTH_SECRET`: computed again at each opening of the window, never stored; the row keeps
 *   its SHA-256 digest only.
 * - A feed ends at « Régénérer le lien », when its person is disabled, and at the demo's reset.
 *   An ended feed's next read gets an empty calendar once, then 404 (the owner's decision of
 *   1 December 2026). The HMAC tells a token of ours whose row the reset emptied from a token
 *   that never was one.
 * - The QR code holds a link of its own: ten minutes, one use, replaced at each opening; its only
 *   answer is the feed's token, for a redirection to `webcal://`.
 */

/** The QR code's link is valid ten minutes (#101). */
export const LINK_MINUTES = 10
/** Reads of one token in an hour: a calendar polls every few hours. */
export const READS_PER_TOKEN_PER_HOUR = 60
/** Reads of tokens that name nothing, from one address in an hour. */
export const UNKNOWN_READS_PER_IP_PER_HOUR = 20

const HOUR = 3_600_000
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

const feedKeys = new Map<string, Buffer>()
function feedKey(secret: string): Buffer {
  if (secret.length < 32) throw new Error('AUTH_SECRET must hold at least 32 characters')
  let key = feedKeys.get(secret)
  if (!key) {
    key = Buffer.from(hkdfSync('sha256', secret, '1vest', 'calendar:feed', 32))
    feedKeys.set(secret, key)
  }
  return key
}

const macOf = (secret: string, nonce: string) =>
  createHmac('sha256', feedKey(secret)).update(`feed:${nonce}`).digest('base64url')

/** The feed's token, from its row and the secret: the same at every opening of the window. */
export const feedToken = (secret: string, feed: { nonce: string }) =>
  `${feed.nonce}.${macOf(secret, feed.nonce)}`

const TOKEN = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/
/** Whether a token was made with today's secret: a rotated secret ends every feed. */
function genuine(secret: string, token: string) {
  const m = TOKEN.exec(token)
  if (!m) return false
  const mac = Buffer.from(m[2] as string)
  const expected = Buffer.from(macOf(secret, m[1] as string))
  return mac.length === expected.length && timingSafeEqual(mac, expected)
}

/** A live row whose token the secret no longer makes: the secret was rotated. */
const stale = (secret: string, f: Feed) => f.tokenHash !== sha256(feedToken(secret, f))

const audienceOf = (rights: Rights): FeedAudience | null =>
  rights.audience === 'investor' || rights.audience === 'partner' ? rights.audience : null

type Feed = typeof t.calendarFeed.$inferSelect

async function liveFeed(db: Database | Tx, userId: string): Promise<Feed | null> {
  const [f] = await db
    .select()
    .from(t.calendarFeed)
    .where(and(eq(t.calendarFeed.userId, userId), isNull(t.calendarFeed.revokedAt)))
  return f ?? null
}

async function createFeed(tx: Tx, rights: Rights, secret: string, now: Date): Promise<Feed> {
  const nonce = randomBytes(16).toString('base64url')
  const id = crypto.randomUUID()
  const [f] = await tx
    .insert(t.calendarFeed)
    .values({
      id,
      userId: rights.userId,
      nonce,
      tokenHash: sha256(feedToken(secret, { nonce })),
      createdAt: now,
    })
    .returning()
  await record(tx, writer(rights, { now }), {
    subjectType: 'calendar_feed',
    subjectId: id,
    action: 'calendar_feed.created',
    staffOnly: true,
  })
  return f as Feed
}

export type FeedView = {
  token: string
  createdAt: Date
  /** The last time a calendar read it: « abonnement envoyé à votre agenda ». */
  readAt: Date | null
}

const viewOf = (secret: string, f: Feed): FeedView => ({
  token: feedToken(secret, f),
  createdAt: f.createdAt,
  readAt: f.readAt,
})

/**
 * `POST /v1/{investor|partner}/calendar/feed`: the person's live feed, made at the first opening
 * of the window. The back office has none (404).
 */
export async function openFeed(
  db: Database,
  rights: Rights,
  secret: string,
  now: Date = new Date(),
): Promise<Outcome<FeedView>> {
  if (!audienceOf(rights)) return notFound()
  const found = await liveFeed(db, rights.userId)
  if (found && !stale(secret, found)) return ok(viewOf(secret, found))
  return write(db, async (tx) => {
    // Two windows opened at once make one feed: the live index refuses the second.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(41, hashtext(${rights.userId}))`)
    return ok(viewOf(secret, await currentFeed(tx, rights, secret, now)))
  })
}

/** The live feed under the person's lock, made when there is none or the secret was rotated. */
async function currentFeed(tx: Tx, rights: Rights, secret: string, now: Date): Promise<Feed> {
  const live = await liveFeed(tx, rights.userId)
  if (live && !stale(secret, live)) return live
  if (live) await endFeed(tx, live, now)
  return createFeed(tx, rights, secret, now)
}

/** Ends a feed: its digest gets one empty answer, then nothing. */
async function endFeed(tx: Tx, f: Feed, now: Date, answeredAt: Date | null = null) {
  await tx.update(t.calendarFeed).set({ revokedAt: now }).where(eq(t.calendarFeed.id, f.id))
  await tx
    .update(t.calendarFeedLink)
    .set({ replacedAt: now })
    .where(and(eq(t.calendarFeedLink.feedId, f.id), isNull(t.calendarFeedLink.replacedAt)))
  await tx
    .insert(t.calendarFeedEnded)
    .values({ tokenHash: f.tokenHash, endedAt: now, answeredAt })
    .onConflictDoNothing()
}

/**
 * `POST /v1/{investor|partner}/calendar/feed/renew`: « Régénérer le lien ». The old address stops
 * (« L'ancien ne fonctionne plus »), a new one is made.
 */
export async function renewFeed(
  db: Database,
  rights: Rights,
  secret: string,
  now: Date = new Date(),
): Promise<Outcome<FeedView>> {
  if (!audienceOf(rights)) return notFound()
  return write(db, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(41, hashtext(${rights.userId}))`)
    const old = await liveFeed(tx, rights.userId)
    if (old) {
      await endFeed(tx, old, now)
      await record(tx, writer(rights, { now }), {
        subjectType: 'calendar_feed',
        subjectId: old.id,
        action: 'calendar_feed.renewed',
        staffOnly: true,
      })
    }
    return ok(viewOf(secret, await createFeed(tx, rights, secret, now)))
  })
}

export type FeedLinkView = { id: string; token: string; expiresAt: Date }

/**
 * `POST /v1/{investor|partner}/calendar/feed/links`: the QR code's link, made at each opening of
 * « Sur votre téléphone »; the earlier ones of the person stop.
 */
export async function createFeedLink(
  db: Database,
  rights: Rights,
  secret: string,
  now: Date = new Date(),
): Promise<Outcome<FeedLinkView>> {
  if (!audienceOf(rights)) return notFound()
  return write(db, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(41, hashtext(${rights.userId}))`)
    const feed = await currentFeed(tx, rights, secret, now)
    await tx
      .update(t.calendarFeedLink)
      .set({ replacedAt: now })
      .where(
        and(eq(t.calendarFeedLink.userId, rights.userId), isNull(t.calendarFeedLink.replacedAt)),
      )
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(now.getTime() + LINK_MINUTES * 60_000)
    const [link] = await tx
      .insert(t.calendarFeedLink)
      .values({
        tokenHash: sha256(token),
        feedId: feed.id,
        userId: rights.userId,
        expiresAt,
        createdAt: now,
      })
      .returning({ id: t.calendarFeedLink.id })
    return ok({ id: (link as { id: string }).id, token, expiresAt })
  })
}

export type FeedLinkState = 'waiting' | 'used' | 'expired' | 'replaced'

/**
 * `GET /v1/{investor|partner}/calendar/feed/links/{id}`: the window's code, as the phone left it
 * (« abonnement envoyé à votre agenda » once used). Another person's link is 404.
 */
export async function readFeedLink(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<{ state: FeedLinkState; expiresAt: Date }>> {
  if (!audienceOf(rights) || !/^[0-9a-f-]{36}$/i.test(id)) return notFound()
  const [l] = await db
    .select()
    .from(t.calendarFeedLink)
    .where(and(eq(t.calendarFeedLink.id, id), eq(t.calendarFeedLink.userId, rights.userId)))
  if (!l) return notFound()
  const state: FeedLinkState = l.usedAt
    ? 'used'
    : l.replacedAt
      ? 'replaced'
      : l.expiresAt <= now
        ? 'expired'
        : 'waiting'
  return ok({ state, expiresAt: l.expiresAt })
}

/** Whether a person may still read: an account disabled reads nothing, as a session. */
async function enabledUser(db: Database | Tx, userId: string) {
  const [u] = await db
    .select({ id: t.appUser.id, audience: t.appUser.audience, locale: t.appUser.locale })
    .from(t.appUser)
    .where(and(eq(t.appUser.id, userId), isNull(t.appUser.disabledAt)))
  return u ?? null
}

/**
 * `POST /v1/calendar-feed/link`, anonymous through a portal's server, the link's token in the
 * `x-feed-token` header: the QR code scanned.
 * A live link is spent and answers the feed's token, for `webcal://`; a link used, replaced,
 * expired, unknown, or whose person is disabled, is 404, the same answer.
 */
export async function spendFeedLink(
  db: Database,
  secret: string,
  token: string,
  now: Date = new Date(),
): Promise<Outcome<{ token: string; audience: FeedAudience }>> {
  if (!token || token.length > 100) return notFound()
  return write(db, async (tx) => {
    const [spent] = await tx
      .update(t.calendarFeedLink)
      .set({ usedAt: now })
      .where(
        and(
          eq(t.calendarFeedLink.tokenHash, sha256(token)),
          isNull(t.calendarFeedLink.usedAt),
          isNull(t.calendarFeedLink.replacedAt),
          gt(t.calendarFeedLink.expiresAt, now),
        ),
      )
      .returning({ feedId: t.calendarFeedLink.feedId, userId: t.calendarFeedLink.userId })
    if (!spent) return notFound()
    const user = await enabledUser(tx, spent.userId)
    const [feed] = await tx
      .select()
      .from(t.calendarFeed)
      .where(and(eq(t.calendarFeed.id, spent.feedId), isNull(t.calendarFeed.revokedAt)))
    const audience = user ? (user.audience as string) : ''
    if (
      !user ||
      !feed ||
      stale(secret, feed) ||
      (audience !== 'investor' && audience !== 'partner')
    ) {
      // Nothing is spent for a link that cannot lead anywhere.
      throw new NoFeed()
    }
    return ok({ token: feedToken(secret, feed), audience: audience as FeedAudience })
  }).catch((e) => {
    if (e instanceof NoFeed) return notFound()
    throw e
  })
}

class NoFeed extends Error {}

export type FeedRead = { audience: FeedAudience; body: string }

/**
 * The calendar's lines as the feed shows them: every line of the person's scope, whatever the
 * list's filters (INV-27). A firm's feed holds the clients its user is the referent of, the firm
 * head's as an adviser's (D2 `PAR-27-etats` 7: « pour les clients dont vous êtes le référent »).
 * The pages stop at `MAX_PAGES`, a guard for one read's time that the demo's data never reaches.
 */
async function linesOf(db: Database, rights: Rights): Promise<CalendarItem[]> {
  const all: CalendarItem[] = []
  let cursor: string | null = null
  const scope = rights.audience === 'partner' ? 'mine' : null
  for (let page = 0; page < MAX_PAGES; page++) {
    const read = await listCalendar(db, rights, { cursor, limit: 100, scope })
    if (!read.ok) return all
    all.push(...feedItems(read.value.items))
    cursor = read.value.next
    if (!cursor) break
  }
  return all
}

/** One read's guard: 50 pages of 100 lines. */
const MAX_PAGES = 50

/**
 * `GET /v1/{investor|partner}/calendar/feed/preview`: « Ce que votre agenda affichera », the
 * feed's own first entries, read with the session's rights, in the page's language. The back
 * office has none (404).
 */
export async function previewFeed(
  db: Database,
  rights: Rights,
  locale: Locale,
  now: Date = new Date(),
): Promise<Outcome<FeedPreview>> {
  const audience = audienceOf(rights)
  if (!audience) return notFound()
  const items = await linesOf(db, rights)
  return ok(previewOf({ audience, locale, spaceUrl: '', items, now }, parisDay(now)))
}

/**
 * `GET /v1/calendar-feed`, anonymous through a portal's server, the token in the `x-feed-token`
 * header: the calendar file of the person, read with her rights of now. An ended feed answers an
 * empty calendar once, then 404: renewed, its person disabled, or emptied by the reset. A token
 * that is not ours, 404. Past its limits, 429: per token, and per address on tokens that name
 * nothing.
 */
export async function readFeed(
  db: Database,
  input: {
    secret: string
    token: string
    ip: string
    portalUrls: Record<FeedAudience, string>
    /**
     * The portal that asks: a feed of the other audience is 404 there. The read is counted
     * against the token's limit, as any read is, but neither the file nor the one empty answer
     * is spent.
     * A feed the reset emptied has no audience left: its one empty answer goes to the portal
     * that asks.
     */
    audience?: FeedAudience
  },
  now: Date = new Date(),
): Promise<Outcome<FeedRead>> {
  const { secret, token } = input
  if (!token || token.length > 100) return notFound()
  const tokenHash = sha256(token)
  const ipHash = keyed(secret, 'ip', input.ip)
  const hourAgo = new Date(now.getTime() - HOUR)
  const [row] = await db
    .select()
    .from(t.calendarFeed)
    .where(eq(t.calendarFeed.tokenHash, tokenHash))
  const [ended] = row
    ? []
    : await db
        .select({ tokenHash: t.calendarFeedEnded.tokenHash })
        .from(t.calendarFeedEnded)
        .where(eq(t.calendarFeedEnded.tokenHash, tokenHash))
  // A token of ours: its HMAC holds under today's secret, or the database knows its digest
  // (a feed made before the secret was rotated).
  const known = genuine(secret, token) || Boolean(row || ended)

  const over = async (q: Database | Tx) => {
    const [byToken] = await q
      .select({ n: sql<number>`count(*)::int` })
      .from(t.calendarFeedRead)
      .where(and(eq(t.calendarFeedRead.tokenHash, tokenHash), gt(t.calendarFeedRead.at, hourAgo)))
    const [byIp] = known
      ? [{ n: 0 }]
      : await q
          .select({ n: sql<number>`count(*)::int` })
          .from(t.calendarFeedRead)
          .where(
            and(
              eq(t.calendarFeedRead.ipHash, ipHash),
              eq(t.calendarFeedRead.known, false),
              gt(t.calendarFeedRead.at, hourAgo),
            ),
          )
    return (
      (byToken?.n ?? 0) >= READS_PER_TOKEN_PER_HOUR ||
      (byIp?.n ?? 0) >= UNKNOWN_READS_PER_IP_PER_HOUR
    )
  }
  // Counted first outside any transaction: a burst refused here never holds every writer's lock.
  if (await over(db)) return tooMany()
  const limited = await write(db, async (tx) => {
    // Counted again under one token's lock, then one address's: a burst cannot pass the count.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(42, hashtext(${tokenHash}))`)
    await tx.execute(sql`SELECT pg_advisory_xact_lock(43, hashtext(${ipHash}))`)
    if (await over(tx)) return true
    await tx.insert(t.calendarFeedRead).values({ tokenHash, ipHash, known, at: now })
    // Older than a day, dropped.
    await tx
      .delete(t.calendarFeedRead)
      .where(lt(t.calendarFeedRead.at, new Date(now.getTime() - 24 * HOUR)))
    return false
  })
  if (limited) return tooMany()
  if (!known) return notFound()

  const user = row && !row.revokedAt ? await enabledUser(db, row.userId) : null
  if (
    row &&
    !row.revokedAt &&
    !stale(secret, row) &&
    user &&
    (user.audience === 'investor' || user.audience === 'partner')
  ) {
    const audience = user.audience as FeedAudience
    if (input.audience && input.audience !== audience) return notFound()
    const rights = await loadRights(db, { sessionId: 'feed', userId: row.userId, audience }, now)
    const items = await linesOf(db, rights)
    await db.update(t.calendarFeed).set({ readAt: now }).where(eq(t.calendarFeed.id, row.id))
    return ok({
      audience,
      body: feedFile({
        audience,
        locale: user.locale as Locale,
        spaceUrl: spaceUrlOf(input.portalUrls, audience),
        items,
        now,
      }),
    })
  }

  // Ended: renewed, its person disabled, the secret rotated, or its row emptied by the reset.
  // One empty answer, at the portal of its audience.
  const audience: FeedAudience = row
    ? await audienceOfUser(db, row.userId)
    : (input.audience ?? 'investor')
  if (input.audience && input.audience !== audience) return notFound()
  const first = await write(db, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(42, hashtext(${tokenHash}))`)
    const [live] = await tx
      .select()
      .from(t.calendarFeed)
      .where(and(eq(t.calendarFeed.tokenHash, tokenHash), isNull(t.calendarFeed.revokedAt)))
    // A disabled person's feed, or one the secret no longer makes, ends at this read, answered.
    if (live) {
      await endFeed(tx, live, now, now)
      return true
    }
    const [answered] = await tx
      .update(t.calendarFeedEnded)
      .set({ answeredAt: now })
      .where(
        and(eq(t.calendarFeedEnded.tokenHash, tokenHash), isNull(t.calendarFeedEnded.answeredAt)),
      )
      .returning({ tokenHash: t.calendarFeedEnded.tokenHash })
    if (answered) return true
    // No row at all: the reset emptied it. Its one answer is now.
    const [inserted] = await tx
      .insert(t.calendarFeedEnded)
      .values({ tokenHash, endedAt: now, answeredAt: now })
      .onConflictDoNothing()
      .returning({ tokenHash: t.calendarFeedEnded.tokenHash })
    return Boolean(inserted)
  })
  if (!first) return notFound()
  return ok({
    audience,
    body: feedFile({
      audience,
      locale: 'fr',
      spaceUrl: spaceUrlOf(input.portalUrls, audience),
      items: [],
      now,
    }),
  })
}

async function audienceOfUser(db: Database, userId: string): Promise<FeedAudience> {
  const [u] = await db
    .select({ audience: t.appUser.audience })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return u?.audience === 'partner' ? 'partner' : 'investor'
}

/** An entry's link: the portal's configured address, never the request's host. */
const spaceUrlOf = (urls: Record<FeedAudience, string>, audience: FeedAudience) =>
  `${urls[audience].replace(/\/$/, '')}${audience === 'partner' ? '/agenda' : '/'}`

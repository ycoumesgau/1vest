import { and, asc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { countedWith } from '../demo/caps'
import { type DemoLimit, limitOf } from '../demo/limit-value'
import { parisDayStart } from '../outbox/outside'
import { namesakeOf } from './namesakes'
import { openSanctionsProvider } from './opensanctions'
import {
  DEMO_PROVIDER,
  type ScreeningLimits,
  type ScreeningMatch,
  type ScreeningProvider,
  ScreeningUnavailable,
} from './screening'

/**
 * The live screening provider, behind the connector's interface (foundations 8.2; lot 6, #146):
 * OpenSanctions' hosted API when the platform holds its key, the demonstration's answers
 * otherwise. Each query costs one of the account's credits, a fixed stock that expires
 * (1 874 left on 6 December 2026, until 24 December 2026, never recharged: the owner, 6 December
 * 2026). Three ceilings guard it, each a cap set in the CMS and nowhere else
 * (`demo/limit-value.ts`): queries per day for every account together, queries in all, and, as
 * every paid feature has (`demo/caps.ts`), queries per day for one account. A query past any is
 * not sent: the screening fails as `quota`, kept as such and never « Aucune ». A fourth bounds the
 * night's pass (`LIVE_NIGHTLY`): it reads the night's count before it asks each file, and leaves
 * a file that would pass it for the next night (`scheduledScreening`).
 */

/** The platform's key for the hosted API (Vercel, `core`, production). */
export const OPENSANCTIONS_KEY = 'OPENSANCTIONS_API_KEY'

/**
 * Queries a day, for every account together. 100 a day spends the stock left in eighteen days,
 * by 24 December 2026, and leaves room for anyone to try a screening (the owner: « laisser un
 * peu de latitude pour que les gens puissent tester »).
 */
export const LIVE_DAILY = { parameter: 'screening.live_queries_per_day', fallback: 100 } as const

/** Queries in all, kept by the reset: under the 1 874 credits left, with a margin. */
export const LIVE_TOTAL = { parameter: 'screening.live_queries_total', fallback: 1_700 } as const

/**
 * Queries a day caused by one account (a created account's inbox counted together, as in
 * `demo/caps.ts`): a fifth of the day's, so that one visitor never spends the day for everyone.
 * An entity's file is three or four queries, a person's one.
 */
export const LIVE_PER_ACCOUNT = {
  parameter: 'demo.live_screenings_per_day',
  fallback: 20,
} as const

/**
 * Queries the night's pass may send in a day from midnight in Paris (BO-44's « Criblage
 * programmé »; the owner, 7 December 2026: each night, if it does not spend too many credits):
 * the queries no account caused, so a cron call delivered twice shares it. On the demonstration's
 * data a first night screens 19 files (25 queries), then none for thirty days
 * (`compliance.rescreen_days`), and again after a reset brings back the seed's old runs. 30 lets
 * that night end, leaves 70 of the day's 100 to visitors, and 30 queries cut at 8 seconds stay
 * under the run's 300. A proposal: the number is the owner's. « Lancer » counts to its account's.
 */
export const LIVE_NIGHTLY = {
  parameter: 'screening.live_queries_per_night',
  fallback: 30,
} as const

/** A ceiling as the CMS sets it, or the code's value while none is written there. */
export const parameterOf = (db: Database, p: DemoLimit) => limitOf(db, p)

/** The queries sent to a provider, today and in all. */
export async function liveCalls(db: Database, provider: string, now: Date) {
  const [row] = await db
    .select({
      today: sql<number>`count(*) FILTER (WHERE ${t.screeningCall.at} >= ${parisDayStart(now)})::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(t.screeningCall)
    .where(eq(t.screeningCall.provider, provider))
  return { today: row?.today ?? 0, total: row?.total ?? 0 }
}

/** Today's queries no account caused: the night's pass's, a second call of the cron's included. */
export async function nightCalls(db: Database, provider: string, now: Date) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.screeningCall)
    .where(
      and(
        eq(t.screeningCall.provider, provider),
        isNull(t.screeningCall.userId),
        gte(t.screeningCall.at, parisDayStart(now)),
      ),
    )
  return row?.n ?? 0
}

/** The lock that orders the counts: its own, which no other writer takes. */
const CALLS_LOCK = sql`SELECT pg_advisory_xact_lock(hashtext('app.screening_call'))`

/**
 * One query counted before it is sent, so that a query that fails or times out is spent too, as
 * the provider counts it. In a transaction of its own, on its own connection, outside the
 * caller's: it takes no lock a writer of the register waits on, and stays counted when that
 * transaction rolls back. Its own lock orders two screenings at once, so neither passes a
 * ceiling the other reached. No timeline row: it is a counter of paid queries, not a domain fact
 * (rule 7 covers domain writes), and the act writes its own (`file.screened`,
 * `file.screening_failed`).
 */
async function spend(
  db: Database,
  provider: string,
  now: Date,
  userId: string | null,
  mailbox: string | undefined,
): Promise<boolean> {
  const users = userId ? await countedWith(db, userId, mailbox) : []
  const [daily, total, perAccount] = [
    await parameterOf(db, LIVE_DAILY),
    await parameterOf(db, LIVE_TOTAL),
    await parameterOf(db, LIVE_PER_ACCOUNT),
  ]
  const since = parisDayStart(now)
  return db.transaction(async (tx) => {
    await tx.execute(CALLS_LOCK)
    const [used] = await tx
      .select({
        today: sql<number>`count(*) FILTER (WHERE ${t.screeningCall.at} >= ${since})::int`,
        total: sql<number>`count(*)::int`,
        mine: users.length
          ? sql<number>`count(*) FILTER (WHERE ${t.screeningCall.at} >= ${since} AND ${inArray(t.screeningCall.userId, users)})::int`
          : sql<number>`0`,
      })
      .from(t.screeningCall)
      .where(eq(t.screeningCall.provider, provider))
    if (
      (used?.today ?? 0) >= daily ||
      (used?.total ?? 0) >= total ||
      (users.length > 0 && Number(used?.mine ?? 0) >= perAccount)
    ) {
      return false
    }
    await tx.insert(t.screeningCall).values({ provider, at: now, userId })
    return true
  })
}

/**
 * The ceilings as they stand, read without the lock (a screen's state, not a gate: `spend` alone
 * decides): the instant today's query reached the day's ceiling, if it was, and whether the
 * account, or the total, has none left.
 */
export async function liveLimits(
  db: Database,
  provider: string,
  now: Date,
  userId: string | null,
  mailbox: string | undefined,
): Promise<ScreeningLimits> {
  const users = userId ? await countedWith(db, userId, mailbox) : []
  const [daily, total, perAccount] = [
    await parameterOf(db, LIVE_DAILY),
    await parameterOf(db, LIVE_TOTAL),
    await parameterOf(db, LIVE_PER_ACCOUNT),
  ]
  const since = parisDayStart(now)
  const [used] = await db
    .select({
      total: sql<number>`count(*)::int`,
      mine: users.length
        ? sql<number>`count(*) FILTER (WHERE ${t.screeningCall.at} >= ${since} AND ${inArray(t.screeningCall.userId, users)})::int`
        : sql<number>`0`,
    })
    .from(t.screeningCall)
    .where(eq(t.screeningCall.provider, provider))
  // The query that reached the ceiling: today's daily-th, in the order they were counted.
  const [reached] =
    daily > 0
      ? await db
          .select({ at: t.screeningCall.at })
          .from(t.screeningCall)
          .where(and(eq(t.screeningCall.provider, provider), gte(t.screeningCall.at, since)))
          .orderBy(asc(t.screeningCall.at), asc(t.screeningCall.id))
          .offset(daily - 1)
          .limit(1)
      : [{ at: since }]
  return {
    dailyReachedAt: reached ? new Date(reached.at) : null,
    mineReached: users.length > 0 && Number(used?.mine ?? 0) >= perAccount,
    totalReached: Number(used?.total ?? 0) >= total,
  }
}

/**
 * The demonstration's invented namesakes (`namesakes.ts`: scenario S-B's persona, journey J1's
 * clients), added to the live answers for their names, and marked « Exemple de démonstration »
 * wherever they show (`example`), so that no one takes one for an entry of a real list (the
 * owner, 6 December 2026).
 */
export function withNamesake(
  subject: { kind: string; name: string },
  found: ScreeningMatch[],
): ScreeningMatch[] {
  const namesake = namesakeOf(subject)
  if (!namesake) return found
  return [...found, { ...namesake, details: { ...namesake.details, example: true } }]
}

/** The live provider: OpenSanctions behind the two ceilings, with S-B's namesake. */
export function liveProvider(
  db: Database,
  apiKey: string,
  opts: {
    fetchImpl?: typeof fetch
    baseUrl?: string
    timeoutMs?: number
    now?: () => Date
    /** The account that caused the screening, for its own day's share; none for the night. */
    userId?: string | null
    mailbox?: string
  } = {},
): ScreeningProvider {
  const client = openSanctionsProvider(apiKey, opts)
  const now = opts.now ?? (() => new Date())
  return {
    name: client.name,
    simulated: false,
    timeoutMs: client.timeoutMs,
    async match(subject) {
      const sent = await spend(db, client.name, now(), opts.userId ?? null, opts.mailbox)
      if (!sent) throw new ScreeningUnavailable('quota')
      return withNamesake(subject, await client.match(subject))
    },
    limits: () => liveLimits(db, client.name, now(), opts.userId ?? null, opts.mailbox),
    listsAsOf: client.listsAsOf,
  }
}

/**
 * The provider a route screens with: live in production when the platform holds the key, the
 * demonstration's otherwise (a preview, a local server or a test, even in a shell that holds the
 * key: their databases count no credit that production would see). The seed, the reset and the
 * checkpoints keep the demonstration's, whatever the platform holds.
 */
export function screeningProvider(
  db: Database,
  /** The account that causes the screening; none for the night's pass. */
  userId: string | null = null,
  env: Record<string, string | undefined> = process.env,
): ScreeningProvider {
  const key = env[OPENSANCTIONS_KEY]?.trim()
  return key && env.VERCEL_ENV === 'production'
    ? liveProvider(db, key, { userId, mailbox: env.DEMO_MAILBOX })
    : DEMO_PROVIDER
}

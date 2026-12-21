import { and, desc, eq, inArray, isNotNull, max } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { setLimit } from '../demo/limit-testing'
import type { Outcome } from '../outcome'
import { updateParameter } from '../parameters/service'
import { getFile } from '../reads'
import { getScreening } from '../reads/screening'
import { reset, seed } from '../seed'
import { seedId } from '../seed/ids'
import { gatePassed } from '../subscriptions/service'
import { fillPersonFile, submitByHolder } from '../test-kit'
import { writer } from '../write'
import {
  LIVE_DAILY,
  LIVE_NIGHTLY,
  LIVE_PER_ACCOUNT,
  LIVE_TOTAL,
  liveCalls,
  liveProvider,
  OPENSANCTIONS_KEY,
  parameterOf,
  screeningProvider,
} from './live-screening'
import { DEMO_PROVIDER, type ScreeningProvider, ScreeningUnavailable } from './screening'
import { relaunchScreening, scheduledScreening } from './screening-monitor'
import { approveFile, decideRequirement, startReview } from './service'

/**
 * The live provider (lot 6, #146): OpenSanctions behind its two ceilings, S-B's namesake marked as
 * an example, and a provider that does not answer never stopping a file's submission, which then
 * waits for a screening before it is approved.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>
const user = (key: string) => seedId('user', key)
const CLIENT = user('client-1')
const COMPLIANCE = user('staff-compliance')
const HOLDER = seedId('holder', 'client-1')
const as = async (userId: string, audience: Audience, now?: Date) => {
  const w = writer(await loadRights(conn.db, { sessionId: 'test', userId, audience }))
  return now ? { ...w, now } : w
}
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const refusal = <T>(outcome: Outcome<T>) => (outcome.ok ? 'ok' : outcome)

/** A stand-in for the hosted API: its answers, and the queries it received. */
function api(results: unknown[] = []) {
  const calls: { url: string; body: unknown }[] = []
  const fetchImpl = (async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) })
    return new Response(JSON.stringify({ responses: { q: { status: 200, results } } }), {
      status: 200,
    })
  }) as typeof fetch
  return { calls, fetchImpl }
}

const person = { kind: 'person' as const, id: 'p', name: 'Camille Martin' }

/** A ceiling set in the CMS, as a builder sets it (`demo/limit-value.ts`). */
const setParameter = (key: string, value: number) => setLimit(conn.db, key, value)

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)
afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('the provider a route screens with', () => {
  it('is live in production with the key, the demonstration’s otherwise', () => {
    const prod = { VERCEL_ENV: 'production' }
    expect(screeningProvider(conn.db, null, prod)).toBe(DEMO_PROVIDER)
    expect(screeningProvider(conn.db, null, { ...prod, [OPENSANCTIONS_KEY]: '  ' })).toBe(
      DEMO_PROVIDER,
    )
    // A preview, a local server or a test in a shell holding the key: never live.
    expect(screeningProvider(conn.db, null, { [OPENSANCTIONS_KEY]: 'k' })).toBe(DEMO_PROVIDER)
    expect(
      screeningProvider(conn.db, null, { VERCEL_ENV: 'preview', [OPENSANCTIONS_KEY]: 'k' }),
    ).toBe(DEMO_PROVIDER)
    const live = screeningProvider(conn.db, null, { ...prod, [OPENSANCTIONS_KEY]: 'k' })
    expect([live.name, live.simulated]).toEqual(['opensanctions', false])
  })
})

describe('the ceilings', () => {
  it('counts each query, and sends none past the day’s ceiling', async () => {
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_DAILY.parameter, 2)
    const day = new Date('2026-12-07T10:00:00Z')
    const { calls, fetchImpl } = api()
    const live = liveProvider(conn.db, 'k', { fetchImpl, now: () => day })
    expect(await live.match(person)).toEqual([])
    expect(await live.match(person)).toEqual([])
    const third = await live.match(person).catch((e: unknown) => e)
    expect((third as ScreeningUnavailable).reason).toBe('quota')
    expect(calls).toHaveLength(2)
    expect(await liveCalls(conn.db, 'opensanctions', day)).toEqual({ today: 2, total: 2 })
    // The next day, from midnight in Paris (23:00 UTC in winter), the day's count starts again.
    const next = liveProvider(conn.db, 'k', {
      fetchImpl,
      now: () => new Date('2026-12-07T23:00:00Z'),
    })
    expect(await next.match(person)).toEqual([])
    expect(calls).toHaveLength(3)
  })

  it('never passes a ceiling under concurrent queries', async () => {
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_DAILY.parameter, 1)
    const day = () => new Date('2026-12-10T10:00:00Z')
    const { calls, fetchImpl } = api()
    const answers = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        liveProvider(conn.db, 'k', { fetchImpl, now: day }).match(person),
      ),
    )
    expect(answers.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    expect(calls).toHaveLength(1)
    expect((await liveCalls(conn.db, 'opensanctions', day())).today).toBe(1)
    await setParameter(LIVE_DAILY.parameter, LIVE_DAILY.fallback)
  })

  it('sends none past the ceiling in all, whatever the day', async () => {
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_DAILY.parameter, 100)
    await setParameter(LIVE_TOTAL.parameter, 1)
    const { calls, fetchImpl } = api()
    const first = liveProvider(conn.db, 'k', {
      fetchImpl,
      now: () => new Date('2026-12-08T10:00:00Z'),
    })
    await first.match(person)
    const later = liveProvider(conn.db, 'k', {
      fetchImpl,
      now: () => new Date('2026-12-12T10:00:00Z'),
    })
    expect(
      (await later.match(person).catch((e: unknown) => e)) instanceof ScreeningUnavailable,
    ).toBe(true)
    expect(calls).toHaveLength(1)
    await setParameter(LIVE_TOTAL.parameter, LIVE_TOTAL.fallback)
  })

  it('sends none past one account’s share of the day; the night’s pass has none', async () => {
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_PER_ACCOUNT.parameter, 1)
    const day = () => new Date('2026-12-09T10:00:00Z')
    const { calls, fetchImpl } = api()
    const mine = liveProvider(conn.db, 'k', { fetchImpl, now: day, userId: COMPLIANCE })
    await mine.match(person)
    const again = await mine.match(person).catch((e: unknown) => e)
    expect((again as ScreeningUnavailable).reason).toBe('quota')
    // Another account, and the pass, still have the day's room.
    await liveProvider(conn.db, 'k', { fetchImpl, now: day, userId: CLIENT }).match(person)
    await liveProvider(conn.db, 'k', { fetchImpl, now: day }).match(person)
    expect(calls).toHaveLength(3)
    await setParameter(LIVE_PER_ACCOUNT.parameter, LIVE_PER_ACCOUNT.fallback)
  })

  it('tells BO-44 where the ceilings stand: the day’s reached, an account’s share spent', async () => {
    await conn.db.delete(t.screeningCall)
    await conn.db.delete(t.screeningFailure)
    await setParameter(LIVE_DAILY.parameter, 2)
    await setParameter(LIVE_PER_ACCOUNT.parameter, 1)
    const morning = new Date('2026-12-11T09:00:00Z')
    const reached = new Date('2026-12-11T15:12:00Z')
    const { fetchImpl } = api()
    const forCompliance = (at: Date) =>
      liveProvider(conn.db, 'k', { fetchImpl, now: () => at, userId: COMPLIANCE })
    expect(await forCompliance(morning).limits?.()).toEqual({
      dailyReachedAt: null,
      mineReached: false,
      totalReached: false,
    })
    await forCompliance(morning).match(person)
    // Compliance's share is spent; the day's is not, until another account's query reaches it.
    expect(await forCompliance(morning).limits?.()).toMatchObject({
      dailyReachedAt: null,
      mineReached: true,
    })
    await liveProvider(conn.db, 'k', { fetchImpl, now: () => reached, userId: CLIENT }).match(
      person,
    )
    const later = new Date('2026-12-11T16:00:00Z')
    expect(await forCompliance(later).limits?.()).toEqual({
      dailyReachedAt: reached,
      mineReached: true,
      totalReached: false,
    })
    // BO-44's provider: a limit of the demonstration, not a failure, even after a query refused.
    await conn.db.insert(t.screeningFailure).values({
      provider: 'opensanctions',
      at: later,
      trigger: 'manual',
      holderId: HOLDER,
      reason: 'quota',
    })
    const rights = await loadRights(conn.db, {
      sessionId: 'test',
      userId: COMPLIANCE,
      audience: 'backoffice',
    })
    const view = value(await getScreening(conn.db, rights, { provider: forCompliance(later) }))
    expect(view.provider).toMatchObject({
      state: 'limited',
      lastFailure: null,
      limits: { dailyReachedAt: reached, mineReached: true },
    })
    // The provider failing is still a failure, whatever the ceilings.
    await conn.db.insert(t.screeningFailure).values({
      provider: 'opensanctions',
      at: new Date('2026-12-11T16:05:00Z'),
      trigger: 'manual',
      holderId: HOLDER,
      reason: 'timeout',
    })
    const failing = value(await getScreening(conn.db, rights, { provider: forCompliance(later) }))
    expect([failing.provider.state, failing.provider.lastFailure?.reason]).toEqual([
      'failed',
      'timeout',
    ])
    // The next day in Paris, neither the day's ceiling nor compliance's share is reached.
    expect(await forCompliance(new Date('2026-12-11T23:30:00Z')).limits?.()).toEqual({
      dailyReachedAt: null,
      mineReached: false,
      totalReached: false,
    })
    await conn.db.delete(t.screeningFailure)
    await setParameter(LIVE_DAILY.parameter, LIVE_DAILY.fallback)
    await setParameter(LIVE_PER_ACCOUNT.parameter, LIVE_PER_ACCOUNT.fallback)
  })

  it('says the provider failed once the ceiling in all is spent: no query goes out again', async () => {
    await conn.db.delete(t.screeningCall)
    await conn.db.delete(t.screeningFailure)
    await setParameter(LIVE_TOTAL.parameter, 1)
    const at = new Date('2026-12-14T10:00:00Z')
    const provider = liveProvider(conn.db, 'k', {
      fetchImpl: api().fetchImpl,
      now: () => at,
      userId: COMPLIANCE,
    })
    await provider.match(person)
    expect((await provider.limits?.())?.totalReached).toBe(true)
    await conn.db.insert(t.screeningFailure).values({
      provider: 'opensanctions',
      at,
      trigger: 'manual',
      holderId: HOLDER,
      reason: 'quota',
    })
    const rights = await loadRights(conn.db, {
      sessionId: 'test',
      userId: COMPLIANCE,
      audience: 'backoffice',
    })
    const view = value(await getScreening(conn.db, rights, { provider }))
    expect([view.provider.state, view.provider.lastFailure?.reason]).toEqual(['failed', 'quota'])
    await conn.db.delete(t.screeningFailure)
    await setParameter(LIVE_TOTAL.parameter, LIVE_TOTAL.fallback)
  })

  it('counts the account BO-44 reads on: its share spent holds « Lancer »', async () => {
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_PER_ACCOUNT.parameter, 1)
    const prod = { VERCEL_ENV: 'production', [OPENSANCTIONS_KEY]: 'k', ...env }
    await conn.db.insert(t.screeningCall).values({
      provider: 'opensanctions',
      at: new Date(),
      userId: COMPLIANCE,
    })
    expect((await screeningProvider(conn.db, COMPLIANCE, prod).limits?.())?.mineReached).toBe(true)
    expect((await screeningProvider(conn.db, null, prod).limits?.())?.mineReached).toBe(false)
    await conn.db.delete(t.screeningCall)
    await setParameter(LIVE_PER_ACCOUNT.parameter, LIVE_PER_ACCOUNT.fallback)
  })

  it('takes each ceiling from the CMS only: the back office changes none, a builder any', async () => {
    const admin = await as(user('staff-admin'), 'backoffice')
    for (const c of [LIVE_DAILY, LIVE_TOTAL, LIVE_PER_ACCOUNT, LIVE_NIGHTLY]) {
      expect(
        refusal(await updateParameter(conn.db, admin, c.parameter, c.fallback - 1)),
      ).toMatchObject({ error: 'invalid', fields: { key: 'unknown' } })
      expect(await parameterOf(conn.db, c)).toBe(c.fallback)
      await setParameter(c.parameter, c.fallback + 1)
      expect(await parameterOf(conn.db, c)).toBe(c.fallback + 1)
      await setLimit(conn.db, c.parameter, null)
      expect(await parameterOf(conn.db, c)).toBe(c.fallback)
    }
  })

  it('counts a query that failed, as the provider charges it', async () => {
    await conn.db.delete(t.screeningCall)
    const failing = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch
    const live = liveProvider(conn.db, 'k', { fetchImpl: failing })
    expect(await live.match(person).catch(() => 'failed')).toBe('failed')
    expect((await liveCalls(conn.db, 'opensanctions', new Date())).total).toBe(1)
  })

  it('keeps the queries counted through the demo’s reset', async () => {
    await conn.db.delete(t.screeningCall)
    await conn.db.insert(t.screeningCall).values({ provider: 'opensanctions', at: new Date() })
    await reset(conn.db, env)
    expect((await liveCalls(conn.db, 'opensanctions', new Date())).total).toBe(1)
  }, 180_000)
})

describe('scenario S-B’s namesake', () => {
  it('is added to the live answers for its persona only, marked as an example', async () => {
    await conn.db.delete(t.screeningCall)
    const real = {
      id: 'Q-real',
      caption: 'A Listed Person',
      score: 0.81,
      match: true,
      properties: { topics: ['sanction'] },
    }
    const { fetchImpl } = api([real])
    const live = liveProvider(conn.db, 'k', { fetchImpl })
    const sb = await live.match({ kind: 'person', id: 'x', name: 'Etienne  ROUVIERE' })
    expect(sb.map((m) => m.providerEntityId)).toEqual(['Q-real', 'DEMO-NAMESAKE-2'])
    expect(sb[1]?.details?.example).toBe(true)
    const other = await live.match(person)
    expect(other.map((m) => m.providerEntityId)).toEqual(['Q-real'])
    const company = await live.match({ kind: 'organisation', id: 'o', name: 'Étienne Rouvière' })
    expect(company.map((m) => m.providerEntityId)).toEqual(['Q-real'])
  })
})

/** A new draft version of client 1's file, current, with its six blocks whole. */
async function newFile() {
  const [{ version } = { version: 0 }] = await conn.db
    .select({ version: max(t.investorFile.version) })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, HOLDER))
  await conn.db
    .update(t.investorFile)
    .set({ isCurrent: null })
    .where(eq(t.investorFile.holderId, HOLDER))
  const [file] = await conn.db
    .insert(t.investorFile)
    .values({ holderId: HOLDER, version: (version ?? 0) + 1, isCurrent: 'yes' })
    .returning()
  const made = file as typeof t.investorFile.$inferSelect
  await fillPersonFile(conn.db, made)
  return made
}

async function waiveGenerated(fileId: string) {
  const generated = await conn.db
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        inArray(t.requirement.status, ['requested', 'received']),
        isNotNull(t.requirement.ruleCode),
      ),
    )
  for (const r of generated) {
    value(
      await decideRequirement(
        conn.db,
        await as(COMPLIANCE, 'backoffice'),
        r.id,
        'waive',
        'Reçu hors ligne',
      ),
    )
  }
}

const down: ScreeningProvider = {
  name: 'opensanctions',
  match: async () => {
    throw new ScreeningUnavailable('unavailable')
  },
}

describe('a provider that does not answer at the submission', () => {
  it('lets the file go, keeps the failure, and holds the approval until a screening runs', async () => {
    const file = await newFile()
    const sent = value(await submitByHolder(conn.db, await as(CLIENT, 'investor'), file.id, down))
    expect(sent.status).toBe('submitted')
    const runs = await conn.db
      .select()
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, file.id))
    expect(runs).toHaveLength(0)
    const [failure] = await conn.db
      .select()
      .from(t.screeningFailure)
      .where(eq(t.screeningFailure.holderId, HOLDER))
    expect([failure?.trigger, failure?.reason]).toEqual(['file_submitted', 'unavailable'])
    const [line] = await conn.db
      .select({ visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, file.id),
          eq(t.timelineEvent.action, 'file.screening_failed'),
        ),
      )
    expect(line?.visible).toBe('no')

    value(await startReview(conn.db, await as(COMPLIANCE, 'backoffice'), file.id))
    await waiveGenerated(file.id)
    expect(
      refusal(await approveFile(conn.db, await as(COMPLIANCE, 'backoffice'), file.id)),
    ).toMatchObject({ error: 'invalid', fields: { screening: 'not_screened' } })
    // BO-41's head says it (D3 v187): compliance reads the screening owed, why and since when.
    const read = value(
      await getFile(
        conn.db,
        await loadRights(conn.db, {
          sessionId: 'test',
          userId: COMPLIANCE,
          audience: 'backoffice',
        }),
        file.id,
      ),
    )
    expect(read.screeningOwed).toEqual({ at: failure?.at, reason: 'unavailable' })
    // Compliance's alone: the client, her adviser and the middle office read none of it.
    for (const [userId, audience] of [
      [CLIENT, 'investor'],
      [user('adviser'), 'partner'],
      [user('staff-middle-office'), 'backoffice'],
    ] as const) {
      const other = await getFile(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId, audience }),
        file.id,
      )
      expect([userId, other.ok, other.ok && other.value.screeningOwed]).toEqual([
        userId,
        true,
        null,
      ])
    }
    // « Relancer un criblage » screens the holder: the file may then be approved.
    const later = new Date(Date.now() + 60_000)
    value(await relaunchScreening(conn.db, await as(COMPLIANCE, 'backoffice', later), HOLDER))
    const approved = value(
      await approveFile(conn.db, await as(COMPLIANCE, 'backoffice', later), file.id),
    )
    expect(approved.status).toBe('approved')
    const after = value(
      await getFile(
        conn.db,
        await loadRights(conn.db, {
          sessionId: 'test',
          userId: COMPLIANCE,
          audience: 'backoffice',
        }),
        file.id,
      ),
    )
    expect(after.screeningOwed).toBe(null)
  })

  it('holds an order’s file gate while the holder’s screening is owed', async () => {
    const [sub] = await conn.db
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.holderId, HOLDER))
      .limit(1)
    if (!sub) throw new Error('no order of client 1 in the seed')
    const gate = () => conn.db.transaction((tx) => gatePassed(tx, sub, 'investor_file'))
    expect(await gate()).toBe(true)
    // A failed screening after the last run: the gate closes until one runs.
    await conn.db.insert(t.screeningFailure).values({
      provider: 'opensanctions',
      at: new Date(Date.now() + 120_000),
      trigger: 'subscription',
      holderId: HOLDER,
      reason: 'timeout',
    })
    expect(await gate()).toBe(false)
    value(
      await relaunchScreening(
        conn.db,
        await as(COMPLIANCE, 'backoffice', new Date(Date.now() + 180_000)),
        HOLDER,
      ),
    )
    expect(await gate()).toBe(true)
  })

  it('has the night’s pass screen a file owed since a failure, whatever its last screening', async () => {
    const file = await newFile()
    const sent = value(
      await submitByHolder(
        conn.db,
        await as(CLIENT, 'investor', new Date(Date.now() + 240_000)),
        file.id,
        down,
      ),
    )
    expect(sent.status).toBe('submitted')
    // Screened recently or not, every file but this one is left by a pass of 100 years.
    const pass = await scheduledScreening(
      conn.db,
      await as(COMPLIANCE, 'backoffice', new Date(Date.now() + 300_000)),
      36_500,
    )
    expect(pass.screened).toBe(1)
    const runs = await conn.db
      .select({ trigger: t.screeningRun.trigger })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, file.id))
    expect(runs.map((r) => r.trigger)).toEqual(['scheduled'])
  })

  it('has the night’s pass screen the owed files first, before the day’s ceiling stops it', async () => {
    const file = await newFile()
    // Screened a moment ago, so its age alone would put it last.
    await conn.db.insert(t.screeningRun).values({
      investorFileId: file.id,
      provider: 'opensanctions',
      trigger: 'manual',
      ranAt: new Date(Date.now() + 300_000),
      hitCount: 0,
      personId: seedId('person', 'client-1'),
    })
    value(
      await submitByHolder(
        conn.db,
        await as(CLIENT, 'investor', new Date(Date.now() + 360_000)),
        file.id,
        down,
      ),
    )
    // One query left in the day: the file owed takes it, before the seed's old approved files.
    let asked = 0
    const once: ScreeningProvider = {
      name: 'opensanctions',
      match: async () => {
        asked += 1
        if (asked > 1) throw new ScreeningUnavailable('quota')
        return []
      },
    }
    const pass = await scheduledScreening(
      conn.db,
      await as(COMPLIANCE, 'backoffice', new Date(Date.now() + 420_000)),
      30,
      once,
    )
    expect(pass.screened).toBe(1)
    expect(pass.left).toBeGreaterThan(0)
    const runs = await conn.db
      .select({ trigger: t.screeningRun.trigger })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, file.id))
      .orderBy(t.screeningRun.ranAt)
    expect(runs.map((r) => r.trigger)).toEqual(['manual', 'scheduled'])
  })
})

describe('the night’s ceiling', () => {
  const DAY = 86_400_000
  /** The night's pass with the live provider, as the cron runs it: no account causes it. */
  const night = async (days: number, minutes = 0) => {
    const at = new Date(Date.now() + days * DAY + minutes * 60_000)
    const { calls, fetchImpl } = api()
    const live = liveProvider(conn.db, 'k', { fetchImpl, now: () => at })
    const report = await scheduledScreening(
      conn.db,
      await as(COMPLIANCE, 'backoffice', at),
      30,
      live,
    )
    return { report, asked: calls.length }
  }
  const lastPass = async () =>
    (
      await conn.db.select().from(t.screeningPass).orderBy(desc(t.screeningPass.startedAt)).limit(1)
    )[0]
  const failures = async () => (await conn.db.select().from(t.screeningFailure)).length
  /** A ceiling for one test, put back whatever it finds. */
  const withCeiling = async (value: number, test: () => Promise<void>) => {
    await setParameter(LIVE_NIGHTLY.parameter, value)
    try {
      await test()
    } finally {
      await setParameter(LIVE_NIGHTLY.parameter, LIVE_NIGHTLY.fallback)
    }
  }

  it('leaves a file bigger than what is left for the next night, and asks the smaller ones', async () => {
    await conn.db.delete(t.screeningCall)
    // A visitor's queries that day count to the day's ceiling and its account's, not the night's.
    await conn.db.insert(t.screeningCall).values(
      [1, 2, 3].map(() => ({
        provider: 'opensanctions',
        at: new Date(Date.now() + 400 * DAY - 60_000),
        userId: CLIENT,
      })),
    )
    await withCeiling(1, async () => {
      // A year on every approved file is due, companies (several queries) first, the oldest.
      const { report, asked } = await night(400)
      expect(asked).toBe(1)
      expect(report.screened).toBe(1)
      expect(report.left).toBeGreaterThan(0)
      expect((await lastPass())?.interrupted).toBe('quota')
      // The cron's call delivered twice: the second shares the night's count and asks nothing.
      const again = await night(400, 1)
      expect([again.asked, again.report.screened]).toEqual([0, 0])
    })
  })

  it('stops a live night at its ceiling, with no failure kept, and lets it end at exactly its queries', async () => {
    await conn.db.delete(t.screeningCall)
    // A night leaves most of the day's queries to the visitors who try a screening.
    expect(LIVE_NIGHTLY.fallback * 2).toBeLessThan(LIVE_DAILY.fallback)
    // Two years on, at the default: the whole demonstration's night.
    const all = await night(800)
    expect(all.report.left).toBe(0)
    expect(all.asked).toBeGreaterThan(1)
    expect(all.asked).toBeLessThanOrEqual(LIVE_NIGHTLY.fallback)
    expect((await lastPass())?.interrupted).toBeNull()
    const n = all.asked
    // The same files a year later: a ceiling of exactly their queries lets the night end.
    await withCeiling(n, async () => {
      const exact = await night(1_200)
      expect([exact.asked, exact.report.left]).toEqual([n, 0])
    })
    // One query fewer: a file is not asked, nothing fails, and it waits for the next night.
    await withCeiling(n - 1, async () => {
      const before = await failures()
      const short = await night(1_600)
      expect(short.asked).toBeLessThan(n)
      expect(short.report.left).toBeGreaterThan(0)
      expect((await lastPass())?.interrupted).toBe('quota')
      // No failure kept: a file due stays due, not owed.
      expect(await failures()).toBe(before)
    })
  })

  it('never bounds the demonstration’s provider, which spends nothing', async () => {
    await withCeiling(0, async () => {
      let asked = 0
      const free: ScreeningProvider = {
        name: 'simulated',
        simulated: true,
        match: async () => {
          asked += 1
          return []
        },
      }
      const at = new Date(Date.now() + 2_000 * DAY)
      const run = await scheduledScreening(
        conn.db,
        await as(COMPLIANCE, 'backoffice', at),
        30,
        free,
      )
      expect(run.left).toBe(0)
      expect(asked).toBeGreaterThan(0)
      expect((await lastPass())?.interrupted).toBeNull()
    })
  })
})

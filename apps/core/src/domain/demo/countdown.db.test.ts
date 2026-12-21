import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Rights } from '../access/authorize'
import * as t from '../db/schema'
import { lastRestore } from '../reads/backoffice'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, TEST_SECRET, value } from '../test-kit'
import {
  type Asker,
  announceReset,
  CARD_ANNOUNCEMENTS,
  CARD_WINDOW_SECONDS,
  cancelReset,
  previewReset,
  resetNotice,
  runReset,
  runWhenDue,
} from './countdown'
import { restoreDemo } from './service'

/**
 * A reset announced 10 seconds before it runs (owner, 15 December 2026; D3 v233, D0 v159): the
 * one who announced it may cancel it, and only they run it; every page reads the notice.
 */
const CODE = 'presenter-code-of-the-test'
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: CODE,
}
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const T0 = new Date('2026-12-15T09:00:00Z')
const later = (seconds: number) => new Date(T0.getTime() + seconds * 1000)
const card = (visitor: string, now = T0): Asker => ({ w: null, visitor, ip: '203.0.113.7', now })
const admin = async (now = T0): Promise<Asker> => ({
  w: await kit.as(seedId('user', 'staff-admin'), 'backoffice', now),
  visitor: null,
  ip: '203.0.113.8',
  now,
})

/** J8 played: the card « Déjà joué » shows, and may ask the soft reset (PRD 50, 6.6). */
const play = async () => {
  const visitor = randomUUID()
  await kit.db.insert(t.visitor).values({ id: visitor, lastSeenAt: T0 })
  await kit.db
    .insert(t.journeyRun)
    .values({ journey: 'J8', entry: 'group', visitorId: visitor, state: 'ended', endedAt: T0 })
}
const staffRows = async (action: string) =>
  kit.db
    .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectType, 'demo'), eq(t.timelineEvent.action, action)))

describe('a reset announced', () => {
  it('is BO-94’s right, or a played card’s', async () => {
    // Before J7, J8 or J9 is played, no card offers it: a browser cannot reset again and again. A
    // shorter journey played does not open it.
    const short = randomUUID()
    await kit.db.insert(t.visitor).values({ id: short, lastSeenAt: T0 })
    await kit.db
      .insert(t.journeyRun)
      .values({ journey: 'J5', entry: 'redemption', visitorId: short, state: 'ended', endedAt: T0 })
    expect(refusal(await previewReset(kit.db, card(randomUUID()), 'demo', env))).toMatchObject({
      status: 409,
      current: 'not_played',
    })
    expect(
      refusal(await announceReset(kit.db, card(randomUUID()), { gesture: 'demo' }, env)),
    ).toMatchObject({ status: 409, current: 'not_played' })
    // Middle office, an adviser, an investor: not BO-94's right, whatever the gesture.
    for (const [key, audience] of [
      ['staff-middle-office', 'backoffice'],
      ['adviser', 'partner'],
      ['client-1', 'investor'],
    ] as const) {
      const who: Asker = {
        w: await kit.as(seedId('user', key), audience, T0),
        visitor: null,
        ip: '203.0.113.9',
        now: T0,
      }
      expect(
        (refusal(await previewReset(kit.db, who, 'demo', env)) as { status: number }).status,
      ).not.toBe(200)
      for (const gesture of ['demo', 'full', 'retail_funded']) {
        const refused = refusal(await announceReset(kit.db, who, { gesture, code: CODE }, env)) as {
          status: number
        }
        expect([403, 404].includes(refused.status)).toBe(true)
      }
    }
    expect(await resetNotice(kit.db, T0)).toBe(null)
    // J7 played once between two resets opens its card too (PRD 50, 6.5).
    await kit.db
      .insert(t.journeyRun)
      .values({ journey: 'J7', entry: 'adviser', visitorId: short, state: 'ended', endedAt: T0 })
    expect(value(await previewReset(kit.db, card(randomUUID()), 'demo', env))).toBeTruthy()
    // No route resets the demo without the countdown: `resetDemo` is for scripts and tests.
    const app = join(__dirname, '..', '..', 'app')
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) =>
        statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)],
      )
    expect(files(app).filter((f) => readFileSync(f, 'utf8').includes('resetDemo'))).toEqual([])
  })

  it('shows what it keeps and who is active, never refused for them', async () => {
    await play()
    const preview = value(await previewReset(kit.db, card(randomUUID()), 'demo', env))
    expect(preview).toMatchObject({ gesture: 'demo', accounts: 0 })
    // A card asks the soft reset only; the full one and the checkpoints are BO-94's.
    expect(refusal(await previewReset(kit.db, card(randomUUID()), 'full', env))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(await announceReset(kit.db, card(randomUUID()), { gesture: 'retail_funded' }, env)),
    ).toMatchObject({ status: 403 })
    expect(refusal(await previewReset(kit.db, card(randomUUID()), 'other', env))).toMatchObject({
      status: 404,
    })
  })

  it('counts the people active: sessions seen in five minutes, the asker’s left out', async () => {
    const seen = (minutes: number) => new Date(T0.getTime() - minutes * 60_000)
    const session = async (key: string, lastSeenAt: Date, revokedAt: Date | null = null) => {
      const [row] = await kit.db
        .insert(t.session)
        .values({
          userId: seedId('user', key),
          audience: 'investor',
          tokenHash: `test-${randomUUID()}`,
          lastSeenAt,
          revokedAt,
          expiresAt: later(3600),
        })
        .returning({ id: t.session.id })
      return row?.id as string
    }
    const mine = await session('staff-admin', seen(1))
    await session('client-1', seen(2))
    await session('adviser', seen(4))
    // Seen too long ago, or ended: not active.
    await session('other-adviser', seen(6))
    await session('adviser-admin', seen(1), seen(1))
    // A browser in a journey, its session not seen: active all the same.
    const walker = randomUUID()
    await kit.db.insert(t.visitor).values({ id: walker, lastSeenAt: seen(1) })
    await kit.db.insert(t.journeyRun).values({ journey: 'J5', entry: 'retail', visitorId: walker })
    const asker = { ...(await admin()), sessionId: mine }
    expect(value(await previewReset(kit.db, asker, 'demo', env)).active).toEqual({
      people: 2,
      inJourney: 1,
      onAccount: 0,
    })
    // The asker's own journey is not someone else's.
    expect(
      value(await previewReset(kit.db, { ...card(walker), sessionId: mine }, 'demo', env)).active,
    ).toEqual({ people: 2, inJourney: 0, onAccount: 0 })
    await kit.db.delete(t.journeyRun)
    await kit.db.delete(t.session)
  })

  it('is cancelled by its announcer only, and shows on every page meanwhile', async () => {
    await play()
    const visitor = randomUUID()
    const announced = value(await announceReset(kit.db, card(visitor), { gesture: 'demo' }, env))
    expect(announced.seconds).toBe(10)
    // One at a time: another card waits.
    expect(
      refusal(await announceReset(kit.db, card(randomUUID(), later(2)), { gesture: 'demo' }, env)),
    ).toMatchObject({ status: 409, current: 'pending' })
    expect(await resetNotice(kit.db, later(3))).toMatchObject({
      state: 'announced',
      gesture: 'demo',
    })
    // Not before its time; not with another token.
    expect(
      refusal(
        await runReset(
          kit.db,
          card(visitor, later(5)),
          { id: announced.id, token: announced.token },
          env,
        ),
      ),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await cancelReset(
          kit.db,
          card(visitor, later(5)),
          { id: announced.id, token: 'x'.repeat(43) },
          env,
        ),
      ),
    ).toMatchObject({ status: 404 })
    value(
      await cancelReset(
        kit.db,
        card(visitor, later(6)),
        { id: announced.id, token: announced.token },
        env,
      ),
    )
    expect(await resetNotice(kit.db, later(7))).toMatchObject({ state: 'cancelled' })
    expect(await resetNotice(kit.db, later(30))).toBe(null)
    // The history keeps the request and its cancellation, staff only (D3 v233, state 4).
    expect((await staffRows('demo.reset_announced')).length > 0).toBe(true)
    const [gone] = await staffRows('demo.reset_cancelled')
    expect(gone).toMatchObject({ after: { gesture: 'demo' }, visible: 'no' })
    // Cancelled, it never runs.
    expect(
      refusal(
        await runReset(
          kit.db,
          card(visitor, later(10)),
          { id: announced.id, token: announced.token },
          env,
        ),
      ),
    ).toMatchObject({ status: 409, current: 'cancelled' })
  })

  it('gives way to an administrator: a card’s announcement never holds BO-94', async () => {
    await play()
    const visitor = randomUUID()
    const start = later(40)
    const theirs = value(
      await announceReset(kit.db, card(visitor, start), { gesture: 'demo' }, env),
    )
    const mine = value(
      await announceReset(kit.db, await admin(later(41)), { gesture: 'demo' }, env),
    )
    expect(
      refusal(
        await runReset(
          kit.db,
          card(visitor, later(50)),
          { id: theirs.id, token: theirs.token },
          env,
        ),
      ),
    ).toMatchObject({ status: 409, current: 'cancelled' })
    // An administrator's own announcement is not replaced by another's.
    expect(
      refusal(await announceReset(kit.db, await admin(later(42)), { gesture: 'demo' }, env)),
    ).toMatchObject({ status: 409, current: 'pending' })
    value(
      await cancelReset(kit.db, await admin(later(43)), { id: mine.id, token: mine.token }, env),
    )
  })

  it('runs once: claimed, it is not cancelled, and a second runner awaits its end', async () => {
    await play()
    const visitor = randomUUID()
    const start = later(100)
    const announced = value(
      await announceReset(kit.db, card(visitor, start), { gesture: 'demo' }, env),
    )
    const token = { id: announced.id, token: announced.token }
    // The server claimed it a moment ago.
    await kit.db
      .update(t.demoReset)
      .set({ startedAt: later(110) })
      .where(eq(t.demoReset.id, announced.id))
    expect(await resetNotice(kit.db, later(111))).toMatchObject({ state: 'running' })
    expect(refusal(await cancelReset(kit.db, card(visitor, later(111)), token, env))).toMatchObject(
      { status: 409, current: 'started' },
    )
    // Another reset waits for it.
    expect(
      refusal(await announceReset(kit.db, await admin(later(112)), { gesture: 'demo' }, env)),
    ).toMatchObject({ status: 409, current: 'pending' })
    // The page asks for the run: it does not run it again; it waits until the reset ended it.
    let waited = 0
    const pause = async () => {
      waited += 1
      if (waited === 2) await kit.db.delete(t.demoReset).where(eq(t.demoReset.id, announced.id))
    }
    expect(
      value(await runReset(kit.db, card(visitor, later(112)), token, env, null, pause)),
    ).toEqual({ gesture: 'demo', kept: 0 })
    expect(waited).toBe(2)
    expect(await staffRows('demo.reset')).toEqual([])
  })

  it('lapses a minute after its time if nobody ran it', async () => {
    await play()
    const visitor = randomUUID()
    const start = later(300)
    const announced = value(
      await announceReset(kit.db, card(visitor, start), { gesture: 'demo' }, env),
    )
    const token = { id: announced.id, token: announced.token }
    expect(
      refusal(await runReset(kit.db, card(visitor, later(300 + 10 + 61)), token, env)),
    ).toMatchObject({ status: 409, current: 'lapsed' })
    expect(await resetNotice(kit.db, later(300 + 10 + 61))).toBe(null)
  })

  it('says « annulée » to everyone when it failed', async () => {
    await play()
    const start = later(500)
    const announced = value(
      await announceReset(kit.db, card(randomUUID(), start), { gesture: 'demo' }, env),
    )
    await kit.db
      .update(t.demoReset)
      .set({ startedAt: later(510), failedAt: later(511) })
      .where(eq(t.demoReset.id, announced.id))
    expect(await resetNotice(kit.db, later(512))).toMatchObject({ state: 'cancelled' })
    expect(await resetNotice(kit.db, later(530))).toBe(null)
  })

  it('never reads « done » for a run that failed', async () => {
    const start = later(600)
    const announced = value(
      await announceReset(kit.db, await admin(start), { gesture: 'retail_to_check' }, env),
    )
    const at = later(610)
    // The checkpoint files its signed form in the bucket: none here, so it fails, all or nothing.
    await expect(
      runReset(kit.db, await admin(at), { id: announced.id, token: announced.token }, env, null),
    ).rejects.toThrow()
    // Its failure reads « annulée », by the run's clock; its time passed, nothing says it ran.
    expect(await resetNotice(kit.db, later(612))).toEqual({
      state: 'cancelled',
      gesture: 'retail_to_check',
      runAt: announced.runAt.toISOString(),
    })
    expect(await resetNotice(kit.db, later(625))).toBe(null)
  })

  it('is run by the server when the page has left, unless cancelled', async () => {
    const start = later(700)
    const cancelled = value(
      await announceReset(kit.db, await admin(start), { gesture: 'demo' }, env),
    )
    value(
      await cancelReset(
        kit.db,
        await admin(later(702)),
        { id: cancelled.id, token: cancelled.token },
        env,
      ),
    )
    const waits: number[] = []
    const pause = async (ms: number) => {
      waits.push(ms)
    }
    const who = await admin(start)
    expect(await runWhenDue(kit.db, cancelled.id, who, env, null, pause, () => later(700))).toBe(
      null,
    )
    // Its time plus two seconds: the page that announced it runs it first.
    expect(waits).toEqual([12_000])
    const announced = value(
      await announceReset(kit.db, await admin(later(720)), { gesture: 'demo' }, env),
    )
    const done = await runWhenDue(kit.db, announced.id, who, env, null, pause, () => later(732))
    expect(done && value(done)).toEqual({ gesture: 'demo', kept: 0 })
    // Every open page reads its end, for the time it was announced for, then nothing (D0 v160).
    expect(await resetNotice(kit.db, later(735))).toEqual({
      state: 'done',
      gesture: 'demo',
      runAt: announced.runAt.toISOString(),
    })
    expect(await resetNotice(kit.db, later(732 + 151))).toBe(null)
    expect(
      value(await lastRestore(kit.db, (await admin(later(733))).w?.rights as Rights)).lastRestore,
    ).toMatchObject({ kind: 'reset', soft: true, by: { id: seedId('user', 'staff-admin') } })
  })

  it('runs at its time, by whoever announced it', async () => {
    await play()
    const visitor = randomUUID()
    const start = later(60)
    const announced = value(
      await announceReset(kit.db, card(visitor, start), { gesture: 'demo' }, env),
    )
    const token = { id: announced.id, token: announced.token }
    const at = new Date(start.getTime() + 10_000)
    // Another browser holding the token still is not its announcer.
    expect(refusal(await runReset(kit.db, card(randomUUID(), at), token, env))).toMatchObject({
      status: 404,
    })
    expect(value(await runReset(kit.db, card(visitor, at), token, env))).toMatchObject({
      gesture: 'demo',
    })
    // BO-94 names it « de la démo », by a visitor (a card has no administrator).
    expect(
      value(await lastRestore(kit.db, (await admin(at)).w?.rights as Rights)).lastRestore,
    ).toMatchObject({
      kind: 'reset',
      soft: true,
      by: null,
    })
    // The reset emptied the announcements: the pages' notice says it ran, for its time.
    expect(await resetNotice(kit.db, at)).toEqual({
      state: 'done',
      gesture: 'demo',
      runAt: announced.runAt.toISOString(),
    })
  })

  it('is announced by the cards a few times per window, then 429; BO-94 is not capped', async () => {
    await play()
    const at = (s: number) => later(3600 + s)
    for (let i = 0; i < CARD_ANNOUNCEMENTS; i += 1) {
      const visitor = randomUUID()
      const mine = value(
        await announceReset(kit.db, card(visitor, at(i)), { gesture: 'demo' }, env),
      )
      value(
        await cancelReset(kit.db, card(visitor, at(i)), { id: mine.id, token: mine.token }, env),
      )
    }
    expect(
      refusal(await announceReset(kit.db, card(randomUUID(), at(30)), { gesture: 'demo' }, env)),
    ).toMatchObject({ status: 429 })
    const theirs = value(await announceReset(kit.db, await admin(at(31)), { gesture: 'demo' }, env))
    value(
      await cancelReset(kit.db, await admin(at(32)), { id: theirs.id, token: theirs.token }, env),
    )
    // The window passed, a card announces again.
    const visitor = randomUUID()
    const again = value(
      await announceReset(
        kit.db,
        card(visitor, at(CARD_WINDOW_SECONDS + 10)),
        { gesture: 'demo' },
        env,
      ),
    )
    value(
      await cancelReset(
        kit.db,
        card(visitor, at(CARD_WINDOW_SECONDS + 11)),
        { id: again.id, token: again.token },
        env,
      ),
    )
  })

  it('reads « done » for a checkpoint that ran, by its key, never for a line without its time', async () => {
    const start = later(2000)
    const announced = value(
      await announceReset(kit.db, await admin(start), { gesture: 'retail_to_check' }, env),
    )
    const at = later(2010)
    expect(
      value(
        await runReset(
          kit.db,
          await admin(at),
          { id: announced.id, token: announced.token },
          env,
          kit.storage,
        ),
      ),
    ).toMatchObject({ gesture: 'retail_to_check' })
    expect(await resetNotice(kit.db, later(2015))).toEqual({
      state: 'done',
      gesture: 'retail_to_check',
      runAt: announced.runAt.toISOString(),
    })
    // A reset run outside an announcement (the seed's own, a script) carries no time: no page
    // waits for it, so nothing says it ran.
    await restoreDemo(kit.db, { visitor: null, now: later(2200) }, true, env, null)
    expect(await resetNotice(kit.db, later(2205))).toBe(null)
  })

  it('asks the presenter’s code for the full reset, when it is announced', async () => {
    const now = later(200)
    expect(
      refusal(await announceReset(kit.db, await admin(now), { gesture: 'full' }, env)),
    ).toMatchObject({ status: 400 })
    const announced = value(
      await announceReset(kit.db, await admin(now), { gesture: 'full', code: CODE }, env),
    )
    expect(
      value(
        await cancelReset(
          kit.db,
          await admin(now),
          { id: announced.id, token: announced.token },
          env,
        ),
      ),
    ).toEqual({ cancelled: true })
  })
})

import { and, count, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { digest, newToken, sameDigest } from '../auth/secrets'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import {
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  tooMany,
  wrongStatus,
} from '../outcome'
import { lockRegister } from '../register/lock'
import { seedPlan, seedRows } from '../seed'
import type { Tx, Writer } from '../write'
import { CHECKPOINTS, restoreCheckpoint } from './checkpoints'
import { realAccounts } from './keep'
import { checkPresenter } from './presenter'
import { READ } from './run-group'
import { ONE_GROUP, resetCounts } from './runs'
import { type Restorer, recordRestore, restoreDemo } from './service'

/**
 * The resets announced before they run (owner, 15 December 2026; D3 v233 BO-94, D0 v159
 * `DemoReset`): whoever starts one sees how many people are active, confirms, and the reset runs
 * 10 seconds later unless they cancel it; meanwhile every open page of the three portals shows
 * it (`notice`). Never a block: the active people are an information.
 *
 * Three gestures: `demo`, the soft reset (no code; BO-94, or a played journey's card in the
 * guide); `full`, the full reset (the presenter's code, checked when it is announced, DL-15);
 * a checkpoint's key (BO-94, on the soft reset, no code). One announced at a time. The server
 * runs it when the countdown ends (`runWhenDue`, after the announcement's answer): leaving the
 * page does not stop it (D3 v233). The page that announced it asks for the run at 0 too, with
 * its token, and waits for its end; whoever comes first claims the row (`started_at`), so it runs
 * once. An announcement nobody could run lapses a minute after its time. The announcement, its
 * cancellation and a failure are written in the timeline, staff only (« L'historique garde la
 * demande et son annulation »).
 */
export const COUNTDOWN_SECONDS = 10
/** The played cards' announcements allowed per window, for every browser together. */
export const CARD_ANNOUNCEMENTS = 6
export const CARD_WINDOW_SECONDS = 600
/** The window in which an announced reset may still run once its countdown ended. */
const LAPSE_SECONDS = 60
/** How long a cancelled announcement stays in the notice (« Remise à zéro annulée »). */
const CANCELLED_SECONDS = 8
/**
 * How long a reset that ran stays in the notice (« La démo est remise à zéro. », D0 v160): from
 * its start, past the longest run (`maxDuration`, 120 s), so every open page reads its end.
 */
const DONE_SECONDS = 150
/** « Personnes actives en ce moment » (D3 v233): seen in the last five minutes. */
const ACTIVE_MINUTES = 5
/** The server's run waits this long after the time: the page that announced it runs it first. */
const SERVER_GRACE_SECONDS = 2
/** A reset claimed is shown running, and blocks another, this long at most. */
const RUN_SECONDS = 90

export type Gesture = 'demo' | 'full' | (typeof CHECKPOINTS)[number]
const GESTURES: readonly string[] = ['demo', 'full', ...CHECKPOINTS]

/** Who asks: an administrator in BO-94 (`w`), or a browser from a journey's card (`w` absent). */
export type Asker = {
  w: Writer | null
  visitor: string | null
  ip: string
  /** The asker's own session: not counted among the people active. */
  sessionId?: string | null
  now: Date
}

const isGesture = (value: unknown): value is Gesture =>
  typeof value === 'string' && GESTURES.includes(value)

/** A staff gesture needs BO-94's right; a journey's card may only ask the soft reset. */
async function allowed(db: Database, who: Asker, gesture: Gesture): Promise<Refusal | null> {
  if (who.w) {
    const decision = await authorize(db, who.w.rights, 'demo.reset', { kind: 'house' })
    if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
    return null
  }
  if (gesture !== 'demo' || !who.visitor) return forbidden()
  // The card shows once J7, J8 or J9 is played (PRD 50, 6.6): held here too, so that a browser that
  // played nothing cannot reset the demo again and again.
  const [played] = await db
    .select({ id: t.journeyRun.id })
    .from(t.journeyRun)
    .where(
      and(
        inArray(t.journeyRun.journey, [...ONE_GROUP]),
        eq(t.journeyRun.state, 'ended'),
        ne(t.journeyRun.entry, READ),
      ),
    )
    .limit(1)
  return played ? null : wrongStatus('not_played')
}

/** The asker's own session, from its token (a journey's card): not one of the people active. */
export async function sessionOfToken(
  db: Database,
  token: string | null,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  if (!token) return null
  const [row] = await db
    .select({ id: t.session.id })
    .from(t.session)
    .where(eq(t.session.tokenHash, digest(env.AUTH_SECRET ?? '', 'session', token)))
    .limit(1)
  return row?.id ?? null
}

/** The announcement's own timeline row, staff only, as the reset's (`recordRestore`). */
const recordBy = (who: { w: Writer | null; visitor: string | null }, now: Date): Restorer =>
  who.w ? { w: { ...who.w, now } } : { visitor: who.visitor, now }

/**
 * What the confirmation shows (D3 v233): what the gesture erases and keeps, and the people active
 * in the last five minutes, the asker left out, of whom those in a guided journey and, for the
 * full reset, those on an account created by sign-up.
 */
export async function previewReset(
  db: Database,
  who: Asker,
  gesture: unknown,
  env: Record<string, string | undefined> = process.env,
) {
  if (!isGesture(gesture)) return notFound()
  const refused = await allowed(db, who, gesture)
  if (refused) return refused
  const since = new Date(who.now.getTime() - ACTIVE_MINUTES * 60_000)
  const counts = await resetCounts(db)
  const real = await realAccounts(db, env.DEMO_MAILBOX)
  // A person active = a session seen in the last five minutes, the asker's left out (D3 v233:
  // « navigateurs vus »; a browser is seen by its session, `core` keeps no page view).
  const sessions = await db
    .select({ userId: t.session.userId })
    .from(t.session)
    .where(
      and(
        isNull(t.session.revokedAt),
        gt(t.session.expiresAt, who.now),
        gt(t.session.lastSeenAt, since),
        who.sessionId ? ne(t.session.id, who.sessionId) : undefined,
      ),
    )
  const [journeys] = await db
    .select({ n: sql<number>`count(DISTINCT ${t.journeyRun.visitorId})::int` })
    .from(t.journeyRun)
    .innerJoin(t.visitor, eq(t.visitor.id, t.journeyRun.visitorId))
    .where(
      and(
        eq(t.journeyRun.state, 'started'),
        gt(t.visitor.lastSeenAt, since),
        who.visitor ? ne(t.journeyRun.visitorId, who.visitor) : undefined,
      ),
    )
  const kept = new Set(real)
  const inJourney = journeys?.n ?? 0
  return ok({
    gesture,
    /** The created accounts: kept by the soft reset and a checkpoint, erased by the full one. */
    accounts: gesture === 'full' ? counts.accounts : real.length,
    // « dossiers de démonstration » (D3 v233): the clients' files made in the demo since the
    // last reset, which it erases: not the seed's (it writes them again), not a real account's.
    demoFiles: await demoFiles(db, real, env),
    active: {
      // A browser in a journey whose session was not seen still counts as active.
      people: Math.max(sessions.length, inJourney),
      inJourney,
      onAccount: gesture === 'full' ? sessions.filter((s) => kept.has(s.userId)).length : 0,
    },
  })
}

/** The files the reset erases: holders the seed does not write, but the real accounts' own. */
async function demoFiles(
  db: Database,
  real: readonly string[],
  env: Record<string, string | undefined>,
): Promise<number> {
  const seeded = new Set<string>()
  for (const [table, rows] of seedRows(env, seedPlan(env))) {
    if (table !== t.holder) continue
    for (const row of rows as { id?: string }[]) if (row.id) seeded.add(row.id)
  }
  const kept =
    real.length > 0
      ? await db
          .select({ id: t.accessGrant.holderId })
          .from(t.accessGrant)
          .where(inArray(t.accessGrant.userId, [...real]))
      : []
  for (const g of kept) if (g.id) seeded.add(g.id)
  const holders = await db.select({ id: t.holder.id }).from(t.holder)
  return holders.filter((h) => !seeded.has(h.id)).length
}

/**
 * The announcement that may still run or show: not cancelled, not failed, and not lapsed, or
 * running (claimed a moment ago).
 */
async function pending(db: Pick<Database, 'select'>, now: Date) {
  const [row] = await db
    .select()
    .from(t.demoReset)
    .where(
      and(
        isNull(t.demoReset.cancelledAt),
        isNull(t.demoReset.failedAt),
        or(
          and(
            isNull(t.demoReset.startedAt),
            gt(t.demoReset.runAt, new Date(now.getTime() - LAPSE_SECONDS * 1000)),
          ),
          gt(t.demoReset.startedAt, new Date(now.getTime() - RUN_SECONDS * 1000)),
        ),
      ),
    )
    .orderBy(desc(t.demoReset.createdAt))
    .limit(1)
  return row ?? null
}

/**
 * « Remettre la démo à zéro », « Tout remettre à zéro » or « Rétablir ce point », confirmed: the
 * countdown starts. The full reset's code is checked here (DL-15). Answers the token that cancels
 * it or runs it, and when it runs; 409 `pending` while another is announced (the notice says when it runs).
 */
export async function announceReset(
  db: Database,
  who: Asker,
  input: { gesture?: unknown; code?: unknown },
  env: Record<string, string | undefined> = process.env,
): Promise<Outcome<{ id: string; token: string; runAt: Date; seconds: number }>> {
  const gesture = input.gesture
  if (!isGesture(gesture)) return invalid({ gesture: 'unknown' })
  const refused = await allowed(db, who, gesture)
  if (refused) return refused
  if (gesture === 'full') {
    const presenter = await checkPresenter(
      db,
      { visitor: who.visitor, ip: who.ip },
      input.code,
      env,
      who.now,
    )
    if (!presenter.ok) return presenter
  }
  const token = newToken()
  const runAt = new Date(who.now.getTime() + COUNTDOWN_SECONDS * 1000)
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    // One announced at a time, whoever asks; the chain's lock first, as every transaction.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app.demo_reset'))`)
    if (!who.w) {
      // A played card may announce and cancel again and again: a few per ten minutes, for every
      // browser together (a visitor id is the browser's own word), then 429.
      const [recent] = await tx
        .select({ n: count() })
        .from(t.demoReset)
        .where(
          and(
            isNull(t.demoReset.userId),
            gte(t.demoReset.createdAt, new Date(who.now.getTime() - CARD_WINDOW_SECONDS * 1000)),
          ),
        )
      if ((recent?.n ?? 0) >= CARD_ANNOUNCEMENTS) return tooMany()
    }
    const other = await pending(tx, who.now)
    if (other) {
      // An administrator's gesture takes the place of a card's that has not run: a visitor's
      // announcement never holds BO-94.
      if (!who.w || other.userId || other.startedAt) return wrongStatus('pending')
      // Only while no runner has claimed it: the claim takes neither lock.
      const [replaced] = await tx
        .update(t.demoReset)
        .set({ cancelledAt: who.now })
        .where(
          and(
            eq(t.demoReset.id, other.id),
            isNull(t.demoReset.cancelledAt),
            isNull(t.demoReset.failedAt),
            isNull(t.demoReset.startedAt),
          ),
        )
        .returning({ id: t.demoReset.id })
      if (!replaced) return wrongStatus('pending')
      await recordRestore(tx as Tx, recordBy(who, who.now), 'demo.reset_cancelled', {
        gesture: other.gesture,
        replaced: true,
      })
    }
    const [row] = await tx
      .insert(t.demoReset)
      .values({
        gesture,
        tokenHash: digest(env.AUTH_SECRET ?? '', 'demo_reset', token),
        visitorId: who.visitor,
        userId: who.w?.rights.userId ?? null,
        runAt,
        createdAt: who.now,
      })
      .returning({ id: t.demoReset.id })
    await recordRestore(tx as Tx, recordBy(who, who.now), 'demo.reset_announced', {
      gesture,
      runAt: runAt.toISOString(),
    })
    return ok({ id: row?.id as string, token, runAt, seconds: COUNTDOWN_SECONDS })
  })
}

async function held(
  db: Database,
  id: unknown,
  token: unknown,
  env: Record<string, string | undefined>,
) {
  if (typeof id !== 'string' || typeof token !== 'string' || token.length < 16) return null
  const [row] = await db
    .select()
    .from(t.demoReset)
    .where(sql`${t.demoReset.id}::text = ${id}`)
    .limit(1)
  if (!row) return null
  const hash = digest(env.AUTH_SECRET ?? '', 'demo_reset', token)
  return sameDigest(hash, row.tokenHash) ? row : null
}

/** « Annuler »: the one who announced it, before it runs. Nothing is erased. */
export async function cancelReset(
  db: Database,
  who: Asker,
  input: { id?: unknown; token?: unknown },
  env: Record<string, string | undefined> = process.env,
): Promise<Outcome<{ cancelled: true }>> {
  const row = await held(db, input.id, input.token, env)
  if (!row) return notFound()
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    // Only while nobody has claimed it: a reset that started is not « annulée ».
    const [done] = await tx
      .update(t.demoReset)
      .set({ cancelledAt: who.now })
      .where(
        and(
          eq(t.demoReset.id, row.id),
          isNull(t.demoReset.cancelledAt),
          isNull(t.demoReset.failedAt),
          isNull(t.demoReset.startedAt),
        ),
      )
      .returning({ id: t.demoReset.id })
    if (!done) {
      if (row.cancelledAt) return wrongStatus('cancelled')
      if (row.failedAt) return wrongStatus('failed')
      return wrongStatus('started')
    }
    await recordRestore(tx as Tx, recordBy(who, who.now), 'demo.reset_cancelled', {
      gesture: row.gesture,
    })
    return ok({ cancelled: true as const })
  })
}

/** Claims the announcement to run it: one runner only, and never once cancelled. */
async function claim(db: Database, id: string, now: Date): Promise<boolean> {
  const [row] = await db
    .update(t.demoReset)
    .set({ startedAt: now })
    .where(
      and(
        eq(t.demoReset.id, id),
        isNull(t.demoReset.startedAt),
        isNull(t.demoReset.cancelledAt),
        isNull(t.demoReset.failedAt),
      ),
    )
    .returning({ id: t.demoReset.id })
  return Boolean(row)
}

type Row = typeof t.demoReset.$inferSelect

/** Runs a claimed announcement. All or nothing; a failure is written on it and in the timeline. */
async function execute(
  db: Database,
  row: Row,
  by: { w: Writer | null; visitor: string | null },
  now: Date,
  env: Record<string, string | undefined>,
  storage: Storage | null,
): Promise<Outcome<{ gesture: Gesture; kept: number }>> {
  const gesture = row.gesture as Gesture
  const fail = () =>
    db.transaction(async (tx) => {
      await lockRegister(tx)
      await tx.update(t.demoReset).set({ failedAt: now }).where(eq(t.demoReset.id, row.id))
      await recordRestore(tx as Tx, recordBy(by, now), 'demo.reset_failed', { gesture })
    })
  try {
    if (gesture === 'demo' || gesture === 'full') {
      const done = await restoreDemo(
        db,
        recordBy(by, now),
        gesture === 'demo',
        env,
        storage,
        row.runAt,
      )
      return ok({ gesture, kept: done.kept })
    }
    if (!by.w) {
      await fail()
      return forbidden()
    }
    const done = await restoreCheckpoint(
      db,
      { ...by.w, now },
      gesture,
      { confirm: gesture, runAt: row.runAt },
      env,
      storage,
    )
    if (!done.ok) {
      await fail()
      return done
    }
    return ok({ gesture, kept: 0 })
  } catch (e) {
    await fail()
    throw e
  }
}

/**
 * A reset another runner claimed: its end is awaited (the reset empties `demo_reset`, a failure
 * marks it), so that the page that announced it moves on as if it had run it.
 */
async function awaitEnd(
  db: Database,
  id: string,
  gesture: Gesture,
  pause: (ms: number) => Promise<void>,
): Promise<Outcome<{ gesture: Gesture; kept: number }>> {
  for (let i = 0; i < RUN_SECONDS; i += 1) {
    const [row] = await db.select().from(t.demoReset).where(eq(t.demoReset.id, id)).limit(1)
    if (!row) return ok({ gesture, kept: 0 })
    if (row.failedAt) return wrongStatus('failed')
    if (row.cancelledAt) return wrongStatus('cancelled')
    await pause(1000)
  }
  return wrongStatus('lapsed')
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * The countdown ended: the page that announced the reset runs it, with its token. All or nothing;
 * a failure is written on the announcement, which then lapses (« Réessayer » announces again). If
 * the server already runs it, its end is awaited.
 */
export async function runReset(
  db: Database,
  who: Asker,
  input: { id?: unknown; token?: unknown },
  env: Record<string, string | undefined> = process.env,
  storage: Storage | null = null,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<Outcome<{ gesture: Gesture; kept: number }>> {
  const row = await held(db, input.id, input.token, env)
  if (!row) return notFound()
  const gesture = row.gesture as Gesture
  if (!isGesture(gesture)) return notFound()
  // Who announced it runs it: the same staff user, or the same browser from a card.
  if (row.userId ? row.userId !== who.w?.rights.userId : row.visitorId !== who.visitor)
    return notFound()
  if (row.cancelledAt) return wrongStatus('cancelled')
  if (row.failedAt) return wrongStatus('failed')
  // A second ahead of the clock is tolerated: the browser counts the same ten seconds.
  if (row.runAt.getTime() - who.now.getTime() > 1000) return invalid({ reset: 'too_early' })
  if (who.now.getTime() - row.runAt.getTime() > LAPSE_SECONDS * 1000) return wrongStatus('lapsed')
  if (!(await claim(db, row.id, who.now))) {
    const [now] = await db.select().from(t.demoReset).where(eq(t.demoReset.id, row.id)).limit(1)
    if (now?.cancelledAt) return wrongStatus('cancelled')
    return awaitEnd(db, row.id, gesture, pause)
  }
  return execute(db, row, who, who.now, env, storage)
}

/**
 * The server's run (D3 v233: « Quitter la page ne l'arrête pas »): after the announcement's
 * answer, it waits for the time, then runs the reset unless it was cancelled or the page ran it.
 * The announcer it runs as is the one who announced it (`by`).
 */
export async function runWhenDue(
  db: Database,
  id: string,
  by: { w: Writer | null; visitor: string | null },
  env: Record<string, string | undefined> = process.env,
  storage: Storage | null = null,
  pause: (ms: number) => Promise<void> = sleep,
  clock: () => Date = () => new Date(),
): Promise<Outcome<{ gesture: Gesture; kept: number }> | null> {
  const [row] = await db.select().from(t.demoReset).where(eq(t.demoReset.id, id)).limit(1)
  if (!row) return null
  const wait = row.runAt.getTime() + SERVER_GRACE_SECONDS * 1000 - clock().getTime()
  if (wait > 0) await pause(wait)
  const now = clock()
  if (!(await claim(db, id, now))) return null
  return execute(db, row, by, now, env, storage)
}

/**
 * What every open page shows (D0 v159 `DemoReset`, v160 while it runs and once it ran): the reset
 * announced and its time, one cancelled a moment ago, or one that ran (`done`, read from its own
 * timeline line, which the reset writes with the time it was announced for: a page ends only the
 * reset it saw). Null otherwise. The same for every visitor, so a portal may cache it a few
 * seconds. While a reset runs, this read waits for its end: the reset empties `demo_reset`.
 */
export async function resetNotice(
  db: Database,
  now: Date,
): Promise<{
  state: 'announced' | 'running' | 'cancelled' | 'done'
  gesture: Gesture
  runAt: string
} | null> {
  const live = await pending(db, now)
  if (live)
    return {
      state: live.startedAt ? 'running' : 'announced',
      gesture: live.gesture as Gesture,
      runAt: live.runAt.toISOString(),
    }
  // Cancelled, or failed (all or nothing, nothing erased): « Remise à zéro annulée » (D3 v233).
  const since = new Date(now.getTime() - CANCELLED_SECONDS * 1000)
  const [cancelled] = await db
    .select()
    .from(t.demoReset)
    .where(or(gt(t.demoReset.cancelledAt, since), gt(t.demoReset.failedAt, since)))
    .orderBy(desc(t.demoReset.createdAt))
    .limit(1)
  if (cancelled)
    return {
      state: 'cancelled',
      gesture: cancelled.gesture as Gesture,
      runAt: cancelled.runAt.toISOString(),
    }
  const [ran] = await db
    .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'demo'),
        gt(t.timelineEvent.occurredAt, new Date(now.getTime() - DONE_SECONDS * 1000)),
        inArray(t.timelineEvent.action, ['demo.reset', 'demo.checkpoint']),
        sql`${t.timelineEvent.after} ->> 'runAt' is not null`,
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
    .limit(1)
  if (!ran) return null
  const after = ran.after as { runAt: string; soft?: boolean; checkpoint?: string }
  const gesture =
    ran.action === 'demo.checkpoint' ? after.checkpoint : after.soft === true ? 'demo' : 'full'
  return isGesture(gesture) ? { state: 'done', gesture, runAt: after.runAt } : null
}

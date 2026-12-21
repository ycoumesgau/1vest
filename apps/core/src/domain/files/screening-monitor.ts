import { and, eq, inArray, max, type SQL, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, notFound, type Outcome, ok, providerUnavailable } from '../outcome'
import { lockRegister } from '../register/lock'
import { record, type Writer } from '../write'
import { LIVE_NIGHTLY, nightCalls, parameterOf } from './live-screening'
import {
  askSubjects,
  DEMO_PROVIDER,
  type ScreenedSubject,
  type ScreeningProvider,
  ScreeningUnavailable,
  SubjectsChanged,
  screenFile,
  screeningOwed,
  subjectsOf,
} from './screening'
import { releaseOrders } from './service'

/**
 * BO-44 « Criblage » (D3 v172 `BO-44-criblage`, `-etats`, `-relancer`): « Relancer un criblage »
 * for a holder, outside the night's pass, and the scheduled pass itself. A provider that does
 * not answer screens nothing: the failure is kept, the file is left as it was.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const RESCREEN_PARAMETER = 'compliance.rescreen_days'
export const RESCREEN_DEFAULT = 30

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

/**
 * The files' daily run, which holds the pass: Vercel's cron on `core` (`apps/core/vercel.json`,
 * `2026-12-06-scheduler.md`), in UTC, called on the production deployment only.
 */
export const NIGHTLY_UTC = { hour: 2, minute: 15 } as const

/** The pass runs each night where the cron calls it: production. Elsewhere, only when asked. */
export const runsNightly = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_ENV === 'production'

/** The next pass after `now`: today's if its hour has not come, tomorrow's otherwise. */
export function nextPassAt(now: Date) {
  const at = new Date(now)
  at.setUTCHours(NIGHTLY_UTC.hour, NIGHTLY_UTC.minute, 0, 0)
  return at.getTime() > now.getTime() ? at : addDays(at, 1)
}

export type Relaunched = {
  ranAt: Date
  provider: string
  hits: number
  subjects: ScreenedSubject[]
}

/** A provider failure, kept in its own transaction: nothing else of the run was written. */
async function failed(
  db: Database,
  w: Writer,
  provider: ScreeningProvider,
  trigger: string,
  holderId: string | null,
  fileId: string | null,
  reason: 'timeout' | 'unavailable' | 'quota',
) {
  await db.transaction(async (tx) => {
    await lockRegister(tx)
    await tx
      .insert(t.screeningFailure)
      .values({ provider: provider.name, at: w.now, trigger, holderId, reason })
    if (fileId && holderId) {
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: fileId,
        holderId,
        action: 'file.screening_failed',
        after: { provider: provider.name, trigger, reason },
        staffOnly: true,
      })
    }
  })
}

/**
 * « Relancer un criblage » (BO-44 states 1 to 6): compliance screens a holder who has a file,
 * even a closed one, now. The run is written with who asked it (« Relancé, par … »); a possible
 * match opens « Revoir une correspondance », as any run does.
 */
export async function relaunchScreening(
  db: Database,
  w: Writer,
  holderId: string,
  provider: ScreeningProvider = DEMO_PROVIDER,
  timeoutMs?: number,
): Promise<Outcome<Relaunched>> {
  if (!UUID.test(holderId)) return notFound()
  const [current] = await db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!current) return notFound()
  const decision = await authorize(db, w.rights, 'screening.decide', {
    kind: 'investor_file',
    id: current.id,
  })
  // The same answer for a holder one may not screen as for one that does not exist.
  if (!decision.allowed) return notFound()
  try {
    // Asked before the transaction: a slow provider holds no lock. Asked again, outside, if the
    // file's people changed in between.
    for (let attempt = 1; ; attempt++) {
      const answers = await askSubjects(db, w, current, provider, timeoutMs)
      try {
        return await atomically(db, async (tx) => {
          const [file] = await tx
            .select()
            .from(t.investorFile)
            .where(eq(t.investorFile.id, current.id))
            .for('update')
          if (!file) return notFound()
          const owed = await screeningOwed(tx, file)
          const run = await screenFile(tx, w, file, 'manual', provider, {
            requestedBy: w.rights.userId,
            timeoutMs,
            answers,
          })
          // A screening owed since a failure, now run with nothing to decide on an approved file
          // (its update due or not, as the order's gate reads it): the orders that waited on it
          // move on, as when a match is cleared.
          if (owed && run.hits === 0 && DUE_STATUSES.includes(file.status)) {
            await releaseOrders(tx, w, file)
          }
          return ok({ ranAt: w.now, provider: provider.name, ...run })
        })
      } catch (e) {
        if (!(e instanceof SubjectsChanged) || attempt >= 3) throw e
      }
    }
  } catch (e) {
    if (!(e instanceof ScreeningUnavailable)) throw e
    await failed(db, w, provider, 'manual', holderId, current.id, e.reason)
    return providerUnavailable(e.reason)
  }
}

type FileStatus = (typeof t.investorFile.$inferSelect)['status']

/** The files the pass screens when their last screening is old: approved, or due for their update. */
const DUE_STATUSES: FileStatus[] = ['approved', 'update_due']

/**
 * The files the pass screens whatever the age of their last screening when one is owed since the
 * provider failed (`screeningOwed`): from their submission on, until a decision closes them.
 */
const OWED_STATUSES: FileStatus[] = ['submitted', 'in_review', 'info_requested', ...DUE_STATUSES]

/**
 * The scheduled pass (foundations 8.2; BO-44 « Criblage programmé »): every current file approved
 * (or due for its update) not screened for the set number of days, and every open file whose
 * screening is owed since the provider failed (a submission, a signature, a relaunch, an earlier
 * pass: `screeningOwed`), owed first, then oldest first. Each file is
 * asked of the provider outside any transaction, then written in its own with the pass's counts:
 * a slow provider holds no lock, and the pass row says what is done while it runs (`finishedAt`
 * null). A file screened since it was found due (another pass, a relaunch) is left. A provider
 * that stops answering interrupts the pass: the failure is kept, and the files left wait for the
 * next pass (state 11). With a paid provider, the night's queries stay under `LIVE_NIGHTLY`: a
 * file that would pass it is not asked and the pass goes on to the next, then closes as `quota`,
 * with no failure kept, since no query failed: a file due stays due, one owed stays owed (its
 * orders still wait), and both are asked again the next night.
 * The pass is closed whatever happens, even when nothing was due (state 10).
 */
export async function scheduledScreening(
  db: Database,
  w: Writer,
  every: number,
  provider: ScreeningProvider = DEMO_PROVIDER,
  timeoutMs?: number,
  /**
   * BO-93 « Resynchroniser » (`integrations/resync.ts`): only the files owed since a failure,
   * none by its age, and only those the visitor sees (`visibleHolder`).
   */
  only?: { owed: true; where: SQL | undefined },
): Promise<{ screened: number; hits: number; left: number }> {
  const before = addDays(w.now, -every)
  const files = await db
    .select({
      file: t.investorFile,
      last: max(t.screeningRun.ranAt),
      failedAt: sql<Date | string | null>`(
        SELECT max(${t.screeningFailure.at}) FROM ${t.screeningFailure}
        WHERE ${t.screeningFailure.holderId} = ${t.investorFile.holderId}
      )`,
    })
    .from(t.investorFile)
    .leftJoin(t.screeningRun, eq(t.screeningRun.investorFileId, t.investorFile.id))
    .where(
      and(
        eq(t.investorFile.isCurrent, 'yes'),
        inArray(t.investorFile.status, OWED_STATUSES),
        only?.where,
      ),
    )
    .groupBy(t.investorFile.id)
  // The same test as `screeningOwed`, on the rows read at once.
  const owes = ({ last, failedAt }: { last: unknown; failedAt: unknown }) =>
    failedAt !== null &&
    (!last || new Date(last as string).getTime() < new Date(failedAt as string).getTime())
  const time = (d: unknown) => (d ? new Date(d as string).getTime() : 0)
  const due = files
    .filter(
      (f) =>
        owes(f) ||
        (!only?.owed &&
          DUE_STATUSES.includes(f.file.status) &&
          (!f.last || new Date(f.last) <= before)),
    )
    .sort((a, b) => Number(owes(b)) - Number(owes(a)) || time(a.last) - time(b.last))
  const opened = await atomically(db, async (tx) => {
    const [pass] = await tx
      .insert(t.screeningPass)
      .values({
        provider: provider.name,
        startedAt: w.now,
        sinceDays: every,
        due: due.length,
        screened: 0,
        hits: 0,
      })
      .returning({ id: t.screeningPass.id })
    await record(tx, w, {
      subjectType: 'screening_pass',
      subjectId: pass?.id as string,
      action: 'screening.pass_started',
      after: { due: due.length, sinceDays: every },
      staffOnly: true,
    })
    return ok(pass?.id as string)
  })
  if (!opened.ok) throw new Error('screening pass not opened')
  const passId = opened.value
  let screened = 0
  let hits = 0
  let interrupted: 'timeout' | 'unavailable' | 'quota' | null = null
  // Paid queries only: the demonstration's provider answers for nothing.
  const budget =
    provider.simulated === true ? Number.POSITIVE_INFINITY : await parameterOf(db, LIVE_NIGHTLY)
  let capped = false
  try {
    for (const { file } of due) {
      const subjects = await subjectsOf(db, w, file)
      // Read again before each file: the night's count holds this pass's queries and another's.
      if ((await nightCalls(db, provider.name, w.now)) + subjects.length > budget) {
        // Left for the next night; a smaller file after it may still fit.
        capped = true
        continue
      }
      let answers: Awaited<ReturnType<typeof askSubjects>>
      try {
        answers = await askSubjects(db, w, file, provider, timeoutMs, subjects)
      } catch (e) {
        if (!(e instanceof ScreeningUnavailable)) throw e
        // Nothing of this file was written: the provider is asked before any row.
        interrupted = e.reason
        await failed(db, w, provider, 'scheduled', file.holderId, file.id, e.reason)
        break
      }
      const run = await atomically(db, async (tx) => {
        const [locked] = await tx
          .select()
          .from(t.investorFile)
          .where(eq(t.investorFile.id, file.id))
          .for('update')
        if (locked?.isCurrent !== 'yes') return ok(null)
        const owed = OWED_STATUSES.includes(locked.status) && (await screeningOwed(tx, locked))
        if (!owed) {
          // Changed since it was found due (closed, replaced, under review): left for the next pass.
          if (!DUE_STATUSES.includes(locked.status)) return ok(null)
          // Screened since (another pass, a relaunch): not screened twice.
          const [{ last } = { last: null }] = await tx
            .select({ last: max(t.screeningRun.ranAt) })
            .from(t.screeningRun)
            .where(eq(t.screeningRun.investorFileId, file.id))
          if (last && new Date(last) > before) return ok(null)
        }
        const done = await screenFile(tx, w, locked, 'scheduled', provider, {
          passId,
          sinceDays: every,
          timeoutMs,
          answers,
        })
        if (owed && done.hits === 0 && DUE_STATUSES.includes(locked.status)) {
          await releaseOrders(tx, w, locked)
        }
        await tx
          .update(t.screeningPass)
          .set({
            screened: sql`${t.screeningPass.screened} + 1`,
            hits: sql`${t.screeningPass.hits} + ${done.hits}`,
          })
          .where(eq(t.screeningPass.id, passId))
        return ok(done)
      }).catch((e: unknown) => {
        if (e instanceof ScreeningUnavailable || e instanceof SubjectsChanged) return e
        throw e
      })
      if (run instanceof ScreeningUnavailable) {
        interrupted = run.reason
        await failed(db, w, provider, 'scheduled', file.holderId, file.id, run.reason)
        break
      }
      // Its people changed between the question and the write: left for the next pass.
      if (run instanceof SubjectsChanged || !run.ok || !run.value) continue
      screened++
      hits += run.value.hits
    }
  } finally {
    // A ceiling reached is said as such, unless the provider stopped answering first.
    if (capped && !interrupted) interrupted = 'quota'
    await atomically(db, async (tx) => {
      await tx
        .update(t.screeningPass)
        .set({ finishedAt: w.now, screened, hits, interrupted })
        .where(eq(t.screeningPass.id, passId))
      await record(tx, w, {
        subjectType: 'screening_pass',
        subjectId: passId,
        action: 'screening.pass',
        after: { due: due.length, screened, hits, interrupted },
        staffOnly: true,
      })
      return ok(null)
    })
  }
  return { screened, hits, left: due.length - screened }
}

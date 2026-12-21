import { and, asc, eq, isNull } from 'drizzle-orm'
import { loadRights } from '../access/authorize'
import { runDailySummaries } from '../account/daily-summary'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { runFileSchedule } from '../files/reviews'
import type { ScreeningProvider } from '../files/screening'
import { type Deliver, deliverPending } from '../outbox/delivery'
import { gateClosed, type Outcome, ok } from '../outcome'
import { startScheduledVotes } from '../votes/backoffice'
import { type Writer, write, writer } from '../write'
import type { ServiceAccount } from './accounts'

/**
 * The platform's scheduler (`2026-12-06-scheduler.md`, #332; the votes' start, BO-82): Vercel's cron calls one route of
 * `/v1/machine/scheduler/` per run, with the scheduler's key. A run that writes (the summaries,
 * the files' daily run) acts as the house's administrator, as an administrator's own run does,
 * with the machine named on every row (`actor_service_kind`, source `system`), as Salesforce acts
 * as its account owner. The delivery of the outbox writes no row of its own (email ADR). Every
 * call its key opens writes one staff-only row on the scheduler's account, with what the run did
 * or why it did not start.
 */
export type ScheduledRun = 'outbox' | 'summaries' | 'files' | 'votes'

/** The route name of each run in `MACHINE_ROUTES.scheduler`. */
export const RUN_ROUTE: Record<ScheduledRun, string> = {
  outbox: 'outbox.deliver',
  summaries: 'summaries.run',
  files: 'files.run',
  votes: 'votes.run',
}

/**
 * The administrator a run acts as: an active back-office user holding a live `admin` role, the
 * oldest first, so that the same one acts from run to run. None: the run does not start.
 */
async function administrator(db: Database): Promise<string | null> {
  const [row] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .innerJoin(t.staffRole, eq(t.staffRole.userId, t.appUser.id))
    .where(
      and(
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
        eq(t.staffRole.role, 'admin'),
        isNull(t.staffRole.revokedAt),
      ),
    )
    .orderBy(asc(t.appUser.createdAt), asc(t.appUser.id))
    .limit(1)
  return row?.id ?? null
}

/** The administrator's writer, with the scheduler named beside them. */
async function schedulerWriter(db: Database, userId: string, now: Date): Promise<Writer> {
  const rights = await loadRights(
    db,
    { sessionId: 'scheduler', userId, audience: 'backoffice' },
    now,
  )
  return writer(rights, { source: 'system', serviceKind: 'scheduler', now })
}

export type RunReport = Record<string, number>

/** One scheduled run, then its row on the scheduler's account. */
export async function runScheduled(
  db: Database,
  service: ServiceAccount,
  run: ScheduledRun,
  options: { deliver: Deliver; now?: Date; provider?: ScreeningProvider },
): Promise<Outcome<RunReport>> {
  const now = options.now ?? new Date()
  let report: RunReport
  if (run === 'outbox') {
    report = { ...(await deliverPending(db, options.deliver, { now })) }
  } else {
    const admin = await administrator(db)
    if (!admin) {
      await callRow(db, service, run, now, { administrator: 0 })
      return gateClosed('administrator')
    }
    const w = await schedulerWriter(db, admin, now)
    const outcome =
      run === 'summaries'
        ? await runDailySummaries(db, w)
        : run === 'votes'
          ? await startScheduledVotes(db, w)
          : await runFileSchedule(db, w, options.provider)
    if (!outcome.ok) {
      // Refused (the administrator lost the right): the call leaves its row all the same.
      await callRow(db, service, run, now, { refused: outcome.status })
      return outcome
    }
    // What the run queued leaves with this call, not at the outbox's next run.
    const delivered = await deliverPending(db, options.deliver, { now })
    report = { ...outcome.value, delivered: delivered.sent }
  }
  await callRow(db, service, run, now, report)
  return ok(report)
}

async function callRow(
  db: Database,
  service: ServiceAccount,
  run: ScheduledRun,
  now: Date,
  after: RunReport,
) {
  // Under the register's lock, as every row of the chain.
  await write(db, async (tx) => {
    await tx.insert(t.timelineEvent).values({
      subjectType: 'service_account',
      subjectId: service.id,
      actorServiceKind: service.kind,
      source: 'system',
      action:
        run === 'outbox'
          ? 'scheduler.outbox_delivered'
          : run === 'summaries'
            ? 'scheduler.summaries_run'
            : run === 'votes'
              ? 'scheduler.votes_run'
              : 'scheduler.files_run',
      after,
      visibleToClient: 'no',
      occurredAt: now,
    })
  })
}

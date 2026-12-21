import { screeningProvider } from '../domain/files/live-screening'
import { RUN_ROUTE, runScheduled, type ScheduledRun } from '../domain/machine/scheduler'
import { deliver } from '../email'
import { database } from './context'
import { answer } from './domain'
import { machineRoute } from './machine'

/**
 * A run of the platform's scheduler (`2026-12-06-scheduler.md`, #332): the route Vercel's cron
 * calls by GET, opened by the scheduler's key for the name its table gives this run, so that a
 * route and its name in `MACHINE_ROUTES` cannot part.
 */
export const scheduledRun = (run: ScheduledRun) =>
  machineRoute('scheduler', RUN_ROUTE[run], async ({ service }) => {
    const db = database()
    // The night's screening pass with the platform's provider: live in production (lot 6).
    return answer(
      await runScheduled(db, service, run, { deliver: deliver(), provider: screeningProvider(db) }),
    )
  })

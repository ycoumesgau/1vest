import { scheduledRun } from '../../../../../api/scheduler'

export const dynamic = 'force-dynamic'
/** A run cut short rolls back whole: five minutes, as core's other long routes. */
export const maxDuration = 300

/** BO-82: the votes opened for a day that has come are started, every hour (`2026-12-06-scheduler.md`). */
export const GET = scheduledRun('votes')

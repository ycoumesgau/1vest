import { scheduledRun } from '../../../../../api/scheduler'

export const dynamic = 'force-dynamic'
/** A run cut short rolls back whole: five minutes, as core's other long routes. */
export const maxDuration = 300

/** #332: the advisers' daily summaries (PAR-80), every hour (`2026-12-06-scheduler.md`). */
export const GET = scheduledRun('summaries')

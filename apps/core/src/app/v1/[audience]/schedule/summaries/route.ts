import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { runDailySummaries } from '../../../../../domain/account/daily-summary'

export const dynamic = 'force-dynamic'

/** The advisers' daily summaries (PAR-80) now; the scheduler runs them each hour (#332). */
export const POST = route(async ({ writer }) =>
  answer(await runDailySummaries(database(), writer())),
)

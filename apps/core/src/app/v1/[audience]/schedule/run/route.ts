import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { screeningProvider } from '../../../../../domain/files/live-screening'
import { runFileSchedule } from '../../../../../domain/files/reviews'

export const dynamic = 'force-dynamic'

/** The daily run of file reviews, escalation, ageing and screening (foundations 8.2, 8.4). */
export const POST = route(async ({ writer }) => {
  const db = database()
  const w = writer()
  // Asked by a person (the administrator's « Lancer »): their account's share counts it, unlike
  // the scheduler's night run.
  return answer(await runFileSchedule(db, w, screeningProvider(db, w.rights.userId)))
})

import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { screeningProvider } from '../../../../domain/files/live-screening'
import { runsNightly } from '../../../../domain/files/screening-monitor'
import { getScreening } from '../../../../domain/reads/screening'

export const dynamic = 'force-dynamic'

/**
 * BO-44 « Criblage »: the scheduled screening (its rule, its last pass, its next one where the
 * platform runs it each night) and the provider's state. Compliance's only.
 */
export const GET = route(async ({ rights }) => {
  const db = database()
  // The caller's own share of the day (« Lancer » held once it is spent) is counted on its account.
  return answer(
    await getScreening(db, rights, {
      provider: screeningProvider(db, rights.userId),
      nightly: runsNightly(),
    }),
  )
})

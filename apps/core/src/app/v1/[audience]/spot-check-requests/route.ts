import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { firmSpotRequests } from '../../../../domain/remuneration/spot-check-answers'

export const dynamic = 'force-dynamic'

/**
 * « Demandes de 1vest » of a sampling check (D2 v194 `PAR-62-sondage`), partner audience:
 * `?household=` for one household's, `?open=1` for those still to answer.
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await firmSpotRequests(database(), rights, {
      householdId: query.get('household'),
      open: query.get('open') === '1',
    }),
  ),
)

import { authConfig, database } from '../../../../../../api/context'
import { answer } from '../../../../../../api/domain'
import { visitorRoute } from '../../../../../../api/visitor'
import { shareRun } from '../../../../../../domain/demo/runs'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['POST'] as const

/** « Jouer ce dossier à plusieurs » (DL-14): the run's link token, a capability. */
export const POST = visitorRoute(async (_request, visitor, params) =>
  answer(await shareRun(database(), authConfig().secret, visitor, params.id ?? ''), 201),
)

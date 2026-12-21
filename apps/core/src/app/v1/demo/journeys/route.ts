import { database } from '../../../../api/context'
import { json } from '../../../../api/handler'
import { visitorRoute } from '../../../../api/visitor'
import { catalogueFor } from '../../../../domain/demo/journeys'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET'] as const

/** DL-01: the offered journeys, with this browser's progress and J8's and J9's availability. */
export const GET = visitorRoute(async (_request, visitor) =>
  json(200, await catalogueFor(database(), visitor)),
)

import { database } from '../../../../api/context'
import { json } from '../../../../api/handler'
import { visitorRoute } from '../../../../api/visitor'
import { progressOf } from '../../../../domain/demo/visitors'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET'] as const

/** DL-12: the journeys this browser finished and whether it saw the video (PRD 4.4). */
export const GET = visitorRoute(async (_request, visitor) =>
  json(200, await progressOf(database(), visitor)),
)

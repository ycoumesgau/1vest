import { database } from '../../../../../api/context'
import { json } from '../../../../../api/handler'
import { visitorRoute } from '../../../../../api/visitor'
import { markVideoSeen } from '../../../../../domain/demo/visitors'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['POST'] as const

/** DL-02: the presentation video was seen; the home then shows it discreetly (PRD 4.3). */
export const POST = visitorRoute(async (_request, visitor) =>
  json(200, await markVideoSeen(database(), visitor)),
)

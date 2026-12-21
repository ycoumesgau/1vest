import { database } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { body, json } from '../../../../../api/handler'
import { visitorRoute } from '../../../../../api/visitor'
import { guidedRun, moveGuidedRun } from '../../../../../domain/demo/guided'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET', 'PATCH'] as const

/** The guide's run (`guidedRun`): one the visitor holds; 404 for any other. */
export const GET = visitorRoute(async (_request, visitor, params) => {
  const run = await guidedRun(database(), visitor, params.id ?? '')
  return run ? json(200, run) : json(404, { error: 'not_found' })
})

/** The guide's step, or the run's end (`moveGuidedRun`). */
export const PATCH = visitorRoute(async (request, visitor, params) => {
  const input = await body(request)
  const fields =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return answer(await moveGuidedRun(database(), visitor, params.id ?? '', fields))
})

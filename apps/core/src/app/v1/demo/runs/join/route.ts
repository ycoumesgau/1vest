import { authConfig, database } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { body } from '../../../../../api/handler'
import { visitorRoute } from '../../../../../api/visitor'
import { joinRun } from '../../../../../domain/demo/runs'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['POST'] as const

/** Joins a run by the token of its link: `{ token }`. */
export const POST = visitorRoute(async (request, visitor) => {
  const input = await body(request)
  const token =
    typeof input === 'object' && input !== null ? (input as { token?: unknown }).token : null
  return answer(await joinRun(database(), authConfig().secret, visitor, token))
})

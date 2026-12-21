import { clientIp, database } from '../../../../../api/context'
import { answer, documentStorage } from '../../../../../api/domain'
import { body, json } from '../../../../../api/handler'
import { visitorRoute } from '../../../../../api/visitor'
import { cancelReset, runReset } from '../../../../../domain/demo/countdown'

export const dynamic = 'force-dynamic'
// The reset writes the whole seed again, or its end is awaited when the server runs it.
export const maxDuration = 120
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['POST'] as const

/** From a journey's card: `{ action: 'cancel' | 'run', token }` on the soft reset it announced. */
export const POST = visitorRoute(async (request, visitor, params) => {
  const input = await body(request)
  const fields =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const who = { w: null, visitor, ip: clientIp(request), now: new Date() }
  const target = { id: params.id, token: fields.token }
  if (fields.action === 'cancel') return answer(await cancelReset(database(), who, target))
  if (fields.action !== 'run') return json(400, { error: 'invalid', fields: { action: 'unknown' } })
  return answer(await runReset(database(), who, target, process.env, documentStorage()))
})

import { database } from '../../../../../api/context'
import { answer, documentStorage, route } from '../../../../../api/domain'
import { logoResponse } from '../../../../../api/logo-response'
import { firmLogo } from '../../../../../domain/firm/brand'

export const dynamic = 'force-dynamic'

/**
 * PAR-61: the firm's logo for its members (`?firm=` when the session belongs to more than one).
 * An SVG is served under a policy that runs nothing in it.
 */
export const GET = route(async ({ rights, query }) => {
  const outcome = await firmLogo(database(), rights, documentStorage(), query.get('firm'))
  if (!outcome.ok) return answer(outcome)
  return logoResponse(outcome.value)
})

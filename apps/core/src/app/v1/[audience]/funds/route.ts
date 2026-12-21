import { database } from '../../../../api/context'
import { answer, page, route } from '../../../../api/domain'
import { invalid } from '../../../../domain/outcome'
import { listFunds } from '../../../../domain/reads/funds'

export const dynamic = 'force-dynamic'

/** PAR-31, INV-30: the funds open for subscription; `?open=false` for the wider catalogue, by cursor. */
export const GET = route(async ({ rights, query }) => {
  const open = query.get('open')
  if (open !== null && open !== 'true' && open !== 'false') {
    return answer(invalid({ open: 'boolean' }))
  }
  return answer(await listFunds(database(), rights, { ...page(query), open: open !== 'false' }))
})

import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getRemuneration } from '../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/** PAR-52 « Rémunération »: the firm head's (`?firm=` when the session has more than one firm). */
export const GET = route(async ({ rights, query }) =>
  answer(await getRemuneration(database(), rights, query.get('firm'))),
)

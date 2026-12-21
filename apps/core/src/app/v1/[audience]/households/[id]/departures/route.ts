import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { leaveHousehold } from '../../../../../../domain/households/members'

export const dynamic = 'force-dynamic'

/** « Sortir du foyer » (D2 v150 states 8 and 9). */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(await leaveHousehold(database(), writer(), params.id as string, body)),
  { body: true },
)

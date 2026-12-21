import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { attachToHousehold } from '../../../../../../domain/households/members'

export const dynamic = 'force-dynamic'

/** « Rattacher à un foyer » (D2 v150 states 3 to 6). */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(await attachToHousehold(database(), writer(), params.id as string, body)),
  { body: true },
)

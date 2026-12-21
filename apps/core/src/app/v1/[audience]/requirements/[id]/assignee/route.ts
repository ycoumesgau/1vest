import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { assignItem, shownItem } from '../../../../../../domain/institutional/entity-file'

export const dynamic = 'force-dynamic'

/** INV-61 « Attribuer »: an item given to a member of the team who may fill. 409 `not_on_team`. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await assignItem(database(), writer(), params.id as string, str(body, 'userId')),
        shownItem,
      ),
    ),
  { body: true },
)

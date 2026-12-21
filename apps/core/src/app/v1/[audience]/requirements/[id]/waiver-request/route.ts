import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { requestWaiver, shownItem } from '../../../../../../domain/institutional/entity-file'

export const dynamic = 'force-dynamic'

/** INV-61 « Non applicable »: the team asks 1vest to waive an item, with its reason. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await requestWaiver(database(), writer(), params.id as string, str(body, 'reason')),
        shownItem,
      ),
    ),
  { body: true },
)

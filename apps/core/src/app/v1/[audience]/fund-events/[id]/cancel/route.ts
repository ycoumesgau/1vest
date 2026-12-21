import { database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { cancelEvent } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/** BO-82 « Annuler l'échéance »: `reason`, required; refused once a payment has moved. */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(await cancelEvent(database(), writer(), params.id as string, str(body, 'reason'))),
  { body: true },
)

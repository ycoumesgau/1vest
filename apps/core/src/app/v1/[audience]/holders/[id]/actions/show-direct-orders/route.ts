import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { showDirectOrders } from '../../../../../../../domain/introductions/service'

export const dynamic = 'force-dynamic'

/**
 * « Montrer mes souscriptions directes à mon conseiller » `{ shown }` (D1 v189 « Votre
 * conseiller », #253): the client's own switch on her holder.
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await showDirectOrders(database(), writer(), params.id as string, { shown: body.shown }),
    ),
  { body: true },
)

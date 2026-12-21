import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { simulateCallPayment } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/**
 * BO-80 « Simuler un virement reçu » on a capital call: the holder's transfer received for the
 * amount expected and matched; the last one pays the call.
 */
export const POST = route(async ({ params, writer }) =>
  answer(await simulateCallPayment(database(), writer(), params.id as string)),
)

import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { sendPayment } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/**
 * BO-80 « Simuler l'envoi »: a distribution's payment sent, the last one paying the distribution;
 * or a statement's, sent by BO-84's « Payer », which pays the statement.
 */
export const POST = route(async ({ params, writer }) =>
  answer(await sendPayment(database(), writer(), params.id as string)),
)

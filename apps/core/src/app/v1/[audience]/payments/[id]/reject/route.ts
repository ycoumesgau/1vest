import { database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { rejectPayment } from '../../../../../../domain/payments/service'

export const dynamic = 'force-dynamic'

/** The middle office sends back a payment it cannot accept; a new one is expected (6.4). */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await rejectPayment(database(), writer(), params.id as string, str(body, 'reason') ?? ''),
    ),
  { body: true },
)

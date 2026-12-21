import { database } from '../../../../../../../api/context'
import { answer, route, str } from '../../../../../../../api/domain'
import { refundSurplus } from '../../../../../../../domain/payments/service'

export const dynamic = 'force-dynamic'

/**
 * The middle office refunds what the order holds beyond what it asks, with a reason: a refund
 * line for exactly the surplus (foundations 9; simulated, as the incoming transfers are).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await refundSurplus(database(), writer(), params.id as string, str(body, 'reason') ?? ''),
      201,
    ),
  { body: true },
)

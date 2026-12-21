import { database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { matchManually } from '../../../../../../domain/payments/service'

export const dynamic = 'force-dynamic'

/**
 * A payment matched by hand, with its reason (foundations 9): a wrong amount by the middle
 * office; another payer by compliance, with `documentId`, the evidence (BO-80).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await matchManually(
        database(),
        writer(),
        params.id as string,
        str(body, 'reason') ?? '',
        str(body, 'documentId'),
      ),
    ),
  { body: true },
)

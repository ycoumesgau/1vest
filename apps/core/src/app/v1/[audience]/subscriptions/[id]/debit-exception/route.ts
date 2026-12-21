import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { askDebitException, shownException } from '../../../../../../domain/payments/exception'

export const dynamic = 'force-dynamic'

/**
 * A direct debit above the threshold, asked by the middle office with a `reason`, the client's
 * agreement (the owner, 2026-11-28). The answer carries the alert: the threshold and the gap.
 * Compliance decides it (`debit-exception/decision`).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await askDebitException(database(), writer(), params.id as string, str(body, 'reason')),
        (asked) => ({ ...shownException(asked), threshold: asked.threshold, gap: asked.gap }),
      ),
      201,
    ),
  { body: true },
)

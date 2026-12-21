import { database } from '../../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../../api/domain'
import {
  decideDebitException,
  shownException,
} from '../../../../../../../domain/payments/exception'

export const dynamic = 'force-dynamic'

/**
 * Compliance's decision on a direct debit above the threshold: `{ "decision": "approve" }`, or
 * `{ "decision": "refuse", "reason" }`. Never by the user who asked it.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const decision = str(body, 'decision')
    if (decision !== 'approve' && decision !== 'refuse')
      return answer({
        ok: false,
        status: 400,
        error: 'invalid',
        fields: { decision: 'approve|refuse' },
      })
    return answer(
      shown(
        await decideDebitException(database(), writer(), params.id as string, {
          decision,
          reason: str(body, 'reason'),
        }),
        shownException,
      ),
    )
  },
  { body: true },
)

import { database } from '../../../../../../api/context'
import { answer, obj, route, str } from '../../../../../../api/domain'
import { confirmEvent } from '../../../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Confirmer »: `amount` as `POST /fund-events` takes it, and `noticeDocumentId`, the
 * notice filed in each holder's documents. Answers the event confirmed.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await confirmEvent(database(), writer(), params.id as string, {
        amount: obj(body, 'amount') ?? null,
        noticeDocumentId: str(body, 'noticeDocumentId') ?? null,
      }),
    ),
  { body: true },
)

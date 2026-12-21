import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { publishReceived } from '../../../../../../domain/documents/service'

export const dynamic = 'force-dynamic'

/**
 * « Une pièce reçue, sans champ » (D3 BO-21-saisir-piece): the back office publishes a piece it
 * filed held, `{ reason, receivedAt?, title? }`.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await publishReceived(database(), writer(), params.id as string, {
        reason: body.reason,
        receivedAt: body.receivedAt,
        title: body.title,
      }),
    ),
  { body: true },
)

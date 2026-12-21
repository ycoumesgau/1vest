import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { requestContact } from '../../../../../../../domain/assisted/service'

export const dynamic = 'force-dynamic'

/**
 * « Demander à être contactée » `{ case, channel, message? }` (investor PRD 5, the assisted path;
 * D1 `BrancheAssistee`): the client, on her own holder; 201 with the middle office's task.
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await requestContact(database(), writer(), params.id as string, {
        case: body.case,
        channel: body.channel,
        message: body.message,
      }),
      201,
    ),
  { body: true },
)

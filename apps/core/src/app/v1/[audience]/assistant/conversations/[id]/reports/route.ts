import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { reportAnswer } from '../../../../../../../domain/assistant/reports'

export const dynamic = 'force-dynamic'

/** « Signaler cette réponse » (#1106): `{ answerHash, reason, details? }`, one of Claire's answers. */
export const POST = route(
  async ({ rights, params, body }) =>
    answer(
      await reportAnswer(database(), rights, params.id as string, {
        answerHash: body.answerHash,
        reason: body.reason,
        details: body.details,
      }),
    ),
  { body: true },
)

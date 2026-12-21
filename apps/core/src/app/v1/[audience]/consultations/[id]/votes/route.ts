import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { castVotes } from '../../../../../../domain/votes/consultations'

export const dynamic = 'force-dynamic'

/**
 * INV-28 « Confirmer le vote »: the entity's vote on every resolution, confirmed by the code,
 * `{ holderId, choices, code }`. Once cast, it is never changed.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await castVotes(
        database(),
        writer(),
        params.id as string,
        { holderId: body.holderId, choices: body.choices, code: body.code },
        authConfig().secret,
      ),
      201,
    ),
  { body: true },
)

import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { requestVoteCode } from '../../../../../../domain/votes/consultations'

export const dynamic = 'force-dynamic'

/**
 * INV-28 « Recevoir le code »: the code that confirms an entity's vote, sealed for its choices,
 * `{ holderId, choices: { [resolutionId]: 'for' | 'against' | 'abstain' } }`. Answers the masked
 * address and the end of validity, never the code.
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      shown(
        await requestVoteCode(
          database(),
          writer(),
          params.id as string,
          { holderId: body.holderId, choices: body.choices },
          authConfig().secret,
        ),
        ({ to, expiresAt }) => ({ to, expiresAt }),
      ),
      201,
    ),
  { body: true },
)

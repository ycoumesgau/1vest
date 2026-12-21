import { authConfig, database } from '../../../../../../../../api/context'
import { answer, route, shown } from '../../../../../../../../api/domain'
import { requestEntityUpdateCode } from '../../../../../../../../domain/institutional/entity-update-service'

export const dynamic = 'force-dynamic'

/**
 * INV-71: the code that signs the update's sending, by e-mail to the sender. Answers the masked
 * address and the end of validity, never the code.
 */
export const POST = route(async ({ params, writer }) =>
  answer(
    shown(
      await requestEntityUpdateCode(database(), writer(), params.id as string, authConfig().secret),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)

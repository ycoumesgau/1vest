import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { requestFileCode } from '../../../../../../domain/files/confirmation'

export const dynamic = 'force-dynamic'

/**
 * INV-48: a code to confirm the file, sent by e-mail to the holder, as an order's
 * `signature-code`. Answers the masked address and the end of validity, never the code.
 */
export const POST = route(async ({ params, writer }) =>
  answer(
    shown(
      await requestFileCode(database(), writer(), params.id as string, authConfig().secret),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)

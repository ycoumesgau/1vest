import { authConfig, database } from '../../../../../../../api/context'
import { answer, route, shown } from '../../../../../../../api/domain'
import { requestFirmCode } from '../../../../../../../domain/remuneration/billing'

export const dynamic = 'force-dynamic'

/**
 * PAR-62, step 3: the code that signs the attestation, by e-mail to the firm head. Answers the
 * masked address and the end of validity, never the code.
 */
export const POST = route(async ({ writer }) =>
  answer(
    shown(
      await requestFirmCode(database(), writer(), authConfig().secret, 'attestation'),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)

import { authConfig, database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { requestBillingCode } from '../../../../../../domain/remuneration/billing'

export const dynamic = 'force-dynamic'

/**
 * PAR-60 « Changer de compte »: a code to confirm it, sent by e-mail to the firm head. Answers the
 * masked address and the end of validity, never the code.
 */
export const POST = route(async ({ writer }) =>
  answer(
    shown(
      await requestBillingCode(database(), writer(), authConfig().secret),
      ({ to, expiresAt }) => ({
        to,
        expiresAt,
      }),
    ),
    201,
  ),
)

import { authConfig, database } from '../../../../../../../../../api/context'
import { answer, route, shown } from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { requestTaxCode } from '../../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/**
 * INV-65: the legal representative's code to sign the form, by e-mail. Answers the masked address
 * and the end of validity, never the code.
 */
export const POST = route(async ({ params, path, writer }) =>
  answer(
    shown(
      await requestTaxCode(database(), writer(), fileOf({ params, path }), authConfig().secret),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)

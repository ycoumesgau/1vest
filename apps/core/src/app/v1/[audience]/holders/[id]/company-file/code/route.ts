import { authConfig, database } from '../../../../../../../api/context'
import { answer, route, shown } from '../../../../../../../api/domain'
import { requestCompanyCode } from '../../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** « Recevoir le code » (D1 (suite) v64 3): the masked address and the end of validity. */
export const POST = route(async ({ params, writer }) =>
  answer(
    shown(
      await requestCompanyCode(database(), writer(), params.id as string, authConfig().secret),
      ({ to, expiresAt }) => ({ to, expiresAt }),
    ),
    201,
  ),
)

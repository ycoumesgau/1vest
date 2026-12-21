import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { getCompanyReview } from '../../../../../../domain/institutional/company-review'

export const dynamic = 'force-dynamic'

/** #1247 (D1 (suite) v64 `SocieteDossier`): a firm's company's file, to its legal representative. */
export const GET = route(async ({ params, writer }) =>
  answer(await getCompanyReview(database(), writer(), params.id as string)),
)

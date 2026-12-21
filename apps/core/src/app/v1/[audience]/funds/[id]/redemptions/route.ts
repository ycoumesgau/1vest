import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listFundRedemptions } from '../../../../../../domain/redemptions/reads'

export const dynamic = 'force-dynamic'

/**
 * BO-83 « Rachats »: the next centralisation, the fund's requests oldest first (`?filter=`
 * `awaiting`, `to_centralise`, `centralised` or `done`), by page of 50 (`?page=`), their counts,
 * and the runs.
 */
export const GET = route(async ({ rights, params, query }) =>
  answer(
    await listFundRedemptions(database(), rights, params.id as string, {
      filter: query.get('filter'),
      page: query.has('page') ? Number(query.get('page')) : null,
    }),
  ),
)

import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { firmHistory } from '../../../../../../domain/reads/firm-history'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Historique » (D3 v201 `BO-51-historique`): the firm's lines, newest first, for
 * BO-51's readers. `?kind=` (`agreement`, `statements`, `attestations`, `advisers`, `clients`,
 * `suspension`, `profile`), `?by=` (`onevest`, `firm`, `auto`), `?period=` (`12m`, the default, `all`,
 * `30d`), `?q=` (the words of a line, from 2 characters, in `?locale=`) and `?page=` (from 1)
 * narrow it.
 */
export const GET = route(async ({ params, rights, query }) =>
  answer(
    await firmHistory(database(), rights, params.id as string, {
      kind: query.get('kind'),
      by: query.get('by'),
      period: query.get('period'),
      q: query.get('q'),
      page: query.get('page'),
      locale: query.get('locale'),
    }),
  ),
)

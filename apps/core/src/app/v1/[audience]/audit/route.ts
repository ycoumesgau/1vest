import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { searchAudit } from '../../../../domain/audit/search'

export const dynamic = 'force-dynamic'

/**
 * BO-91 « Journal d'audit »: the timeline searched, newest first, for those who read the audit
 * log. `?user=` (an id), `?subject=` (part of a reference or a name), `?kind=` (`decision`,
 * `change`, `on_behalf`, `access`, `payment`, `parameter`), `?since=` and `?until=` (ISO
 * times), `?page=` (from 1) and `?perPage=` narrow it. The export is `register/export`.
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await searchAudit(database(), rights, {
      user: query.get('user'),
      subject: query.get('subject'),
      kind: query.get('kind'),
      since: query.get('since'),
      until: query.get('until'),
      page: query.get('page'),
      perPage: query.get('perPage'),
    }),
  ),
)

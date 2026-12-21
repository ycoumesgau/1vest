import { database } from '../../../../api/context'
import { answer, page, route } from '../../../../api/domain'
import { listCalendar } from '../../../../domain/events/calendar'

export const dynamic = 'force-dynamic'

/**
 * INV-27 « Calendrier » and PAR-27 « Agenda »: what is dated for the session's holders, by day,
 * paged; `from`, `to` (YYYY-MM-DD), `holderId`, `fundId`, `kind` (`capital_call`,
 * `distribution`, `assembly`, `redemption`, `file_update`), and for a firm `scope=mine` and
 * `adviserId`. `pending`, on the unfiltered first page of an LP team: its entities with no date
 * yet and a commitment still to sign.
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await listCalendar(database(), rights, {
      ...page(query),
      from: query.get('from'),
      to: query.get('to'),
      holderId: query.get('holderId'),
      fundId: query.get('fundId'),
      kind: query.get('kind'),
      scope: query.get('scope'),
      adviserId: query.get('adviserId'),
    }),
  ),
)

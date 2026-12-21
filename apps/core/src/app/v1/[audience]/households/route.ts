import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { searchHouseholds } from '../../../../domain/households/members'

export const dynamic = 'force-dynamic'

/** « Foyer à rejoindre » (D2 v150 state 4): the session's firm's households, by a name. */
export const GET = route(async ({ rights, query }) =>
  answer(await searchHouseholds(database(), { rights }, { q: query.get('q') })),
)

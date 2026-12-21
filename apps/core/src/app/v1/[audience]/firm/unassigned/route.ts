import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { membersHouseholds } from '../../../../../domain/firm/service'

export const dynamic = 'force-dynamic'

/** PAR-60 « Choisir son conseiller »: the firm's clients with no referent, and its members. */
export const GET = route(async ({ rights, query }) =>
  answer(await membersHouseholds(database(), rights, { firmId: query.get('firm'), userId: null })),
)

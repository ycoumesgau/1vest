import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { membersHouseholds } from '../../../../../../../domain/firm/service'

export const dynamic = 'force-dynamic'

/** PAR-60, state 1: a member's clients to reassign before they leave, and the other members. */
export const GET = route(async ({ rights, params, query }) =>
  answer(
    await membersHouseholds(database(), rights, {
      firmId: query.get('firm'),
      userId: params.id as string,
    }),
  ),
)

import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { expectedPeople } from '../../../../../../domain/subscriptions/expected-people'

export const dynamic = 'force-dynamic'

/**
 * « Changer la personne attendue » (D3 BO-21-reprise-personne): whom the order may wait on, for
 * whoever may take it over; the choice goes to `take_over` as `owner` and `ownerUserId`.
 */
export const GET = route(async ({ params, rights }) =>
  answer(await expectedPeople(database(), rights, params.id as string)),
)

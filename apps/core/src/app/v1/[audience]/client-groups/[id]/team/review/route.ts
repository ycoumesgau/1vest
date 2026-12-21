import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { confirmReview } from '../../../../../../../domain/institutional/team'

export const dynamic = 'force-dynamic'

/** INV-72 « Tout est exact » (BO-34 rule 4): the team administrator confirms the list. */
export const POST = route(
  async ({ params, writer }) =>
    answer(await confirmReview(database(), writer(), params.id as string), 201),
  { body: 'optional' },
)

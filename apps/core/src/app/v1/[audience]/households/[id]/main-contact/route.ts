import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { setMainContact } from '../../../../../../domain/households/members'

export const dynamic = 'force-dynamic'

/** « Nommer contact principal » (D2 v150 state 7). */
export const POST = route(
  async ({ body, writer, params }) =>
    answer(await setMainContact(database(), writer(), params.id as string, body)),
  { body: true },
)

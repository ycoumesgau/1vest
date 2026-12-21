import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { contactDone } from '../../../../../../domain/assisted/service'

export const dynamic = 'force-dynamic'

/**
 * « Cliente contactée » `{ note? }` (investor PRD 5, the assisted path): the middle office closes
 * the task of a contact request once it has contacted her.
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(await contactDone(database(), writer(), params.id as string, { note: body.note })),
  { body: true },
)

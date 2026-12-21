import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { notFound } from '../../../../../../api/handler'
import { listMessagesToAdviser } from '../../../../../../domain/contact/adviser'

export const dynamic = 'force-dynamic'

/** D1 v66 2 b « Vos messages à … »: the holder's messages to its advisers (#1258). */
export const GET = route(async ({ rights, params }) => {
  if (rights.audience !== 'investor') return notFound()
  return answer(await listMessagesToAdviser(database(), { rights }, params.id as string))
})

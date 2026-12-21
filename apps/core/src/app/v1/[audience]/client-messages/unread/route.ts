import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { notFound } from '../../../../../api/handler'
import { unreadClientMessages } from '../../../../../domain/contact/adviser'

export const dynamic = 'force-dynamic'

/** D2 v214: the clients with a message the reader has not opened, and how many (#1258). */
export const GET = route(async ({ rights }) => {
  if (rights.audience !== 'partner') return notFound()
  return answer(await unreadClientMessages(database(), { rights }))
})

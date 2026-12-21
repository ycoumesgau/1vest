import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { notFound } from '../../../../../../api/handler'
import { listClientMessages } from '../../../../../../domain/contact/adviser'

export const dynamic = 'force-dynamic'

/** D2 v214 « Messages » tab: the client's messages to the adviser's firm (#1258). */
export const GET = route(async ({ rights, params }) => {
  if (rights.audience !== 'partner') return notFound()
  return answer(await listClientMessages(database(), { rights }, params.id as string))
})

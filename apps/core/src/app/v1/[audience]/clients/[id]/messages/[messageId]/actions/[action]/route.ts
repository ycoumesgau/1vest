import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { notFound } from '../../../../../../../../../api/handler'
import { markClientMessage } from '../../../../../../../../../domain/contact/adviser'

export const dynamic = 'force-dynamic'

/** D2 v214: the reader's own mark on a client's message, `read` or `unread` (#1258). */
export const POST = route(async ({ rights, params, writer }) => {
  if (rights.audience !== 'partner') return notFound()
  const read = params.action === 'read' ? true : params.action === 'unread' ? false : null
  if (read === null) return notFound()
  return answer(
    await markClientMessage(
      database(),
      writer(),
      params.id as string,
      params.messageId as string,
      read,
    ),
  )
})

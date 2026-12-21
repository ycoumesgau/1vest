import { database } from '../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  route,
  storageUnavailable,
} from '../../../../../../../../api/domain'
import { notFound } from '../../../../../../../../api/handler'
import { clientMessageAttachment } from '../../../../../../../../domain/contact/adviser'

export const dynamic = 'force-dynamic'

/** D2 v214 state 1: the file a client joined to a message, as a URL of 300 seconds (#1258). */
export const GET = route(async ({ rights, params, writer }) => {
  if (rights.audience !== 'partner') return notFound()
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(
    await clientMessageAttachment(
      database(),
      writer(),
      storage,
      params.id as string,
      params.messageId as string,
    ),
  )
})

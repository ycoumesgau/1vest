import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../api/domain'
import { notFound } from '../../../../../api/handler'
import { prepareAttachment } from '../../../../../domain/contact/service'

export const dynamic = 'force-dynamic'

/**
 * INV-105: a signed upload URL for a request's attachment, under a key `core` derives (security
 * ADR, point 5), with a document's types, size and the day's uploads.
 */
export const POST = route(
  async ({ rights, body, writer }) => {
    if (rights.audience !== 'investor' && rights.audience !== 'partner') return notFound()
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareAttachment(database(), writer(), storage, {
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
      }),
      201,
    )
  },
  { body: true },
)

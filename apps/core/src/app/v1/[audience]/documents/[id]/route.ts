import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable, str } from '../../../../../api/domain'
import { deleteDocument, downloadUrl } from '../../../../../domain/documents/service'

export const dynamic = 'force-dynamic'

/** A download URL of 300 seconds, logged. */
export const GET = route(async ({ params, writer }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(await downloadUrl(database(), writer(), storage, params.id as string))
})

/**
 * The middle office removes a document filed by mistake, with a reason; the adviser withdraws the
 * evidence they dropped, while no origin is given (#239).
 */
export const DELETE = route(
  async ({ body, params, writer }) =>
    answer(
      await deleteDocument(database(), writer(), params.id as string, str(body, 'reason') ?? ''),
    ),
  { body: true },
)

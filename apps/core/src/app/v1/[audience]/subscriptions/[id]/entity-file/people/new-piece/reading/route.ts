import { database } from '../../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../../api/file-of'
import { StorageUnavailable } from '../../../../../../../../../domain/documents/storage'
import { readNewPersonPiece } from '../../../../../../../../../domain/institutional/entity-person-add'
import { ReadingUnavailable } from '../../../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * The piece dropped on the new card read ((suite) v31 point 9 b): `{ documentId }`; answers the
 * fields proposed, the name included. 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readNewPersonPiece(
          database(),
          writer(),
          storage,
          paperEngine(),
          fileOf({ params, path }),
          {
            documentId: body.documentId,
          },
        ),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true, ids: ['id'] },
)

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
import { readPersonIdentity } from '../../../../../../../../../domain/institutional/entity-people'
import { ReadingUnavailable } from '../../../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * A person's identity piece read on their card ((suite) v29 point 11 b and c): `{ documentId }`,
 * the piece just deposited; answers the fields proposed. 503 `reading_unavailable` while no engine
 * reads.
 */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readPersonIdentity(
          database(),
          writer(),
          storage,
          paperEngine(),
          fileOf({ params, path }),
          params.personId,
          { documentId: body.documentId },
        ),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true, ids: ['id', 'personId'] },
)

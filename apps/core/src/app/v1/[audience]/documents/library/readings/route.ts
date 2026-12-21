import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../api/domain'
import { libraryEngine } from '../../../../../../api/library'
import { readLibraryUpload } from '../../../../../../domain/documents/library'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * BO-70, step 2: `{ key }`, the file read and matched to the data. Answers the proposal, each
 * field `{ value, page, confidence }` or null; 503 `reading_unavailable`; 429 `daily_cap`.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readLibraryUpload(database(), writer(), storage, libraryEngine(), { key: body.key }),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

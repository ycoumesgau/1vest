import { database } from '../../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../../../../api/domain'
import { libraryEngine } from '../../../../../../../../../api/library'
import { readDepositFile } from '../../../../../../../../../domain/documents/deposits'
import { StorageUnavailable } from '../../../../../../../../../domain/documents/storage'
import { ReadingUnavailable } from '../../../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * The file read and matched to the data: `{ file }` with its proposal and confidence; 503
 * `reading_unavailable` and 429 `daily_cap` `bulk_readings` leave it `unread`.
 */
export const POST = route(
  async ({ writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readDepositFile(
          database(),
          writer(),
          storage,
          libraryEngine(),
          params.id as string,
          params.fileId as string,
        ),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { ids: ['id', 'fileId'] },
)

import { authConfig, database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { readRequest } from '../../../../../../../domain/institutional/team-request'
import { ReadingUnavailable } from '../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * BO-34 « Lecture automatique »: `{ key, mimeType }`, the written request dropped and read,
 * matched with the team; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readRequest(
          database(),
          writer(),
          storage,
          paperEngine(),
          params.id as string,
          {
            key: body.key,
            mimeType: body.mimeType,
          },
          authConfig().mailbox,
        ),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

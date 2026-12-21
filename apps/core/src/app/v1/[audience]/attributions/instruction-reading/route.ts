import { database } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../api/domain'
import { StorageUnavailable } from '../../../../../domain/documents/storage'
import { readInstruction } from '../../../../../domain/remuneration/attributions'
import { ReadingUnavailable } from '../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * BO-85 « Lecture automatique »: `{ key, mimeType }`, the instruction dropped and read, matched
 * with the holdings and the firms; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readInstruction(database(), writer(), storage, paperEngine(), {
          key: body.key,
          mimeType: body.mimeType,
        }),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

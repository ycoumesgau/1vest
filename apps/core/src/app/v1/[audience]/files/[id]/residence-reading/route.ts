import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { readResidence } from '../../../../../../domain/files/residence-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a), the proof of the
 * new residence dropped first: `{ documentId }`, the piece read. Answers `{ documentId, type,
 * country, name, date, read }`, what the reading proposes (null where it read nothing certain)
 * and how many fields it gives; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readResidence(database(), writer(), storage, paperEngine(), params.id as string, {
          documentId: body.documentId,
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

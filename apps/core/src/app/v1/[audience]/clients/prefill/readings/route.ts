import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../api/domain'
import { clientFormEngine } from '../../../../../../api/prefill'
import { readPrefill } from '../../../../../../domain/clients/prefill'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * PAR-23, step 2: `{ key }`, the document read, then removed whatever happens. Answers
 * `{ readingId, pageCount, pages, fields }`, each field `{ value, page, confidence }` or null;
 * 400 `{ file: 'unreadable' }` when nothing could be read; 503 `reading_unavailable`; 429
 * `daily_cap` once the day's readings are spent.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readPrefill(database(), writer(), storage, clientFormEngine(), { key: body.key }),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

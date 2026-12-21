import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import {
  ReadingUnavailable,
  readForFiling,
} from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * D2 PAR-33 « Déposer un bulletin signé sur papier » (#243): `{ documentId, mandateDocumentId? }`,
 * the scans uploaded for the order, read and compared with it before the adviser files them.
 * Answers what was read, each check (`conform`, `differs`, `missing`) and the day of page 4 when
 * it may be filed; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readForFiling(database(), writer(), storage, paperEngine(), params.id as string, {
          documentId: str(body, 'documentId'),
          mandateDocumentId: str(body, 'mandateDocumentId'),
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

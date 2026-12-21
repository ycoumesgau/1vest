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
import { readRegistry } from '../../../../../../domain/files/registry-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * « Aider le client » on a company's update (D2 v184 `PAR-26-aide` 20 a), the register extract
 * (Kbis) dropped first: `{ documentId }`, the piece read. Answers `{ documentId, date, legalName,
 * registrationNumber, president, read, checks: { register, file } }`, what the reading proposes
 * (null where it read nothing certain), how many fields it gives and how it compares with the
 * national register and the file; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readRegistry(database(), writer(), storage, paperEngine(), params.id as string, {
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

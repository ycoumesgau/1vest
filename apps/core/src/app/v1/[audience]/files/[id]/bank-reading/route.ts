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
import { readRib } from '../../../../../../domain/files/bank-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * « Coordonnées bancaires », the RIB dropped first (« Pièce d'abord »): `{ documentId }`, the
 * RIB read. Answers `{ documentId, iban, bic, accountHolder, read }`, what the reading proposes
 * (null where it read nothing certain) and how many fields it gives; 503 `reading_unavailable`
 * while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readRib(database(), writer(), storage, paperEngine(), params.id as string, {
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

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
import { readFirmRib } from '../../../../../../domain/remuneration/billing'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * PAR-60 « Changer de compte » (D2 v147, state 3): `{ key, mimeType, title }`, the firm's RIB
 * uploaded, filed and read. Answers `{ documentId, iban, bic, accountHolder }`.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readFirmRib(database(), writer(), storage, paperEngine(), {
          key: body.key,
          mimeType: body.mimeType,
          title: body.title,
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

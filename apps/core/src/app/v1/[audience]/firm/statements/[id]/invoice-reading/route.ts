import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { readFirmInvoice } from '../../../../../../../domain/remuneration/billing'
import { ReadingUnavailable } from '../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * PAR-53 « Déposer ma facture » (D2 v147, state 2): `{ key, mimeType, title }`, the firm's invoice
 * uploaded, filed and read. Answers `{ documentId, number, amount }`; 503 `reading_unavailable`
 * while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readFirmInvoice(database(), writer(), storage, paperEngine(), params.id as string, {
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

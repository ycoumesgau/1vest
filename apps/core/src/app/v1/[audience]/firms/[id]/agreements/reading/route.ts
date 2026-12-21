import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  route,
  storageUnavailable,
} from '../../../../../../../api/domain'
import { json } from '../../../../../../../api/handler'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import {
  droppedPageCount,
  readAgreement,
} from '../../../../../../../domain/remuneration/agreement-version'
import { ReadingUnavailable } from '../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Enregistrer une nouvelle version », step 2: `{ key, mimeType }`, the signed agreement
 * read and matched with the classes of the version it follows. 503 `reading_unavailable` while
 * no engine reads, and 429 `daily_cap`, each with the file's `pageCount`.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    const input = { key: body.key, mimeType: body.mimeType }
    // A reading refused or unavailable still says the file's pages (D3 v187, states 3 and 12).
    const pages = () => droppedPageCount(storage, params.id as string, input)
    try {
      const read = await readAgreement(
        database(),
        writer(),
        storage,
        paperEngine(),
        params.id as string,
        input,
      )
      if (!read.ok && read.status === 429 && read.error === 'daily_cap')
        return json(429, { error: 'daily_cap', feature: read.feature, pageCount: await pages() })
      return answer(read)
    } catch (e) {
      if (e instanceof ReadingUnavailable)
        return json(503, { error: 'reading_unavailable', pageCount: await pages() })
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

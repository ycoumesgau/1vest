import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { readEntityAccounts } from '../../../../../../../domain/institutional/entity-accounts'
import { ReadingUnavailable } from '../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * The annual accounts read on their line (D1 (suite) v29 point 1, frame 1f): `{ requirementId }`,
 * the item whose piece was just filed. Answers INV-62's read, the three thresholds proposed
 * « d'après les comptes annuels {year} » when the reading gives them; 503 `reading_unavailable`
 * while no engine reads.
 */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readEntityAccounts(
          database(),
          writer(),
          storage,
          paperEngine(),
          fileOf({ params, path }),
          {
            requirementId: body.requirementId,
          },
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

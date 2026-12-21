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
import { getEntityOwnership } from '../../../../../../../domain/institutional/entity-ownership'
import {
  readEntityOwnership,
  readOwnershipProof,
} from '../../../../../../../domain/institutional/entity-ownership-reading'
import { ReadingUnavailable } from '../../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * The ownership chart or the capitalisation table read on its line (D1 (suite) v30 point 2):
 * `{ requirementId }`, the item whose piece was just filed. Answers INV-63's read, the links read
 * proposed in the graph; 503 `reading_unavailable` while no engine reads. `{ documentId }`: a
 * document added from the panel (v30 point 3), read for the panel to pre-fill, nothing proposed.
 */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    const w = writer()
    try {
      if (body.documentId !== undefined)
        return answer(
          await readOwnershipProof(
            database(),
            w,
            storage,
            paperEngine(),
            fileOf({ params, path }),
            {
              documentId: body.documentId,
            },
          ),
        )
      const read = await readEntityOwnership(
        database(),
        w,
        storage,
        paperEngine(),
        fileOf({ params, path }),
        { requirementId: body.requirementId },
      )
      if (!read.ok) return answer(read)
      return answer(await getEntityOwnership(database(), w.rights, fileOf({ params, path }), w.now))
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

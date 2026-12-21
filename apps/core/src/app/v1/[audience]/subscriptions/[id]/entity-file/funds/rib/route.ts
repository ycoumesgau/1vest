import { database } from '../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  route,
  storageUnavailable,
} from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { readEntityRib } from '../../../../../../../../domain/institutional/entity-funds'

export const dynamic = 'force-dynamic'

/**
 * INV-66, the entity's RIB just filed on its item (`{ documentId }`): the account's, then read
 * (« Pièce d'abord »); no reading to be had leaves the fields to type (23 a), never an error.
 */
export const POST = route(
  async ({ body, params, path, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await readEntityRib(database(), writer(), storage, paperEngine(), fileOf({ params, path }), {
        documentId: body.documentId,
      }),
    )
  },
  { body: true },
)

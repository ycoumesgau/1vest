import { database } from '../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  route,
  storageUnavailable,
} from '../../../../../../../../api/domain'
import { changeDepositFile } from '../../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/** `{ remove: true }` (« Retirer ») or `{ accepted: false }` (« Corriger »): `{ file }`. */
export const PATCH = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await changeDepositFile(
        database(),
        writer(),
        storage,
        params.id as string,
        params.fileId as string,
        { remove: body.remove, accepted: body.accepted },
      ),
    )
  },
  { body: true, ids: ['id', 'fileId'] },
)

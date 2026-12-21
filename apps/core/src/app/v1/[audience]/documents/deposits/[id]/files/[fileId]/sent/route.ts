import { database } from '../../../../../../../../../api/context'
import {
  answer,
  documentStorage,
  route,
  storageUnavailable,
} from '../../../../../../../../../api/domain'
import { confirmDepositFile } from '../../../../../../../../../domain/documents/deposits'
import { StorageUnavailable } from '../../../../../../../../../domain/documents/storage'

export const dynamic = 'force-dynamic'

/**
 * The file's bytes sent, checked: `{ file }`; refused, the file is removed and 400 says why
 * (`file`: `type`, `size`, `content`, `locked`).
 */
export const POST = route(
  async ({ writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await confirmDepositFile(
          database(),
          writer(),
          storage,
          params.id as string,
          params.fileId as string,
        ),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { ids: ['id', 'fileId'] },
)

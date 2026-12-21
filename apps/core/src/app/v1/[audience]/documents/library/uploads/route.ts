import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { prepareLibraryUpload } from '../../../../../../domain/documents/library'

export const dynamic = 'force-dynamic'

/** BO-70, step 1: a signed URL for a PDF dropped in the library, spending the day's uploads. */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareLibraryUpload(database(), writer(), storage, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

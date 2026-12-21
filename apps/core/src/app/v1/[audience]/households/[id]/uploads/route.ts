import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { prepareReviewUpload } from '../../../../../../domain/households/file'

export const dynamic = 'force-dynamic'

/** Step 1 of a review's report from a household's file: a signed URL under the firm's key. */
export const POST = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareReviewUpload(database(), writer(), storage, params.id as string, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

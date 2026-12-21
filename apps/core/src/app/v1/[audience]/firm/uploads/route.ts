import { database } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../api/domain'
import { prepareFirmUpload } from '../../../../../domain/remuneration/billing'

export const dynamic = 'force-dynamic'

/** Step 1 of a firm's own file (its invoice, its RIB): a signed URL under the firm's key. */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareFirmUpload(database(), writer(), storage, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

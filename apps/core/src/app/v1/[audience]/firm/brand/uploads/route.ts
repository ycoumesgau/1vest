import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { prepareBrandUpload } from '../../../../../../domain/firm/brand'

export const dynamic = 'force-dynamic'

/** PAR-61, step 1 of a logo (or an SVG's PNG): a signed URL under the firm's brand key. */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareBrandUpload(database(), writer(), storage, {
        firmId: str(body, 'firmId') ?? null,
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

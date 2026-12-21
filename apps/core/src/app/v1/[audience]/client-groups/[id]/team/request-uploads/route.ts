import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../../api/domain'
import { prepareRequestUpload } from '../../../../../../../domain/institutional/team-request'

export const dynamic = 'force-dynamic'

/** BO-34: a signed URL for the LP's written request, `{ mimeType, sizeBytes }`. */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareRequestUpload(database(), writer(), storage, params.id as string, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

import { database } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../api/domain'
import { prepareInstructionUpload } from '../../../../../domain/remuneration/attributions'

export const dynamic = 'force-dynamic'

/** BO-85: a signed URL for the client's written instruction, `{ mimeType, sizeBytes }`. */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareInstructionUpload(database(), writer(), storage, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

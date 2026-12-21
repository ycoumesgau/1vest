import { database } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../api/domain'
import { prepareNotice } from '../../../../../domain/events/notice'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Déposer un document », step 1: `fundId`, `mimeType` (a PDF) and `sizeBytes`; a signed
 * URL under the fund's key, which the browser sends the bytes to.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareNotice(database(), writer(), storage, {
        fundId: str(body, 'fundId') ?? '',
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

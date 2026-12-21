import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { preparePrefillUpload } from '../../../../../../domain/clients/prefill'

export const dynamic = 'force-dynamic'

/**
 * PAR-22 « Déposer un document existant », step 1: `{ mimeType, sizeBytes, adviserFirmId? }`, a
 * signed URL under the firm's and the adviser's prefix, before the client exists. 201
 * `{ key, url, token }`; 429 `daily_cap` once the day's uploads are spent.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await preparePrefillUpload(database(), writer(), storage, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
        adviserFirmId: str(body, 'adviserFirmId') ?? null,
      }),
      201,
    )
  },
  { body: true },
)

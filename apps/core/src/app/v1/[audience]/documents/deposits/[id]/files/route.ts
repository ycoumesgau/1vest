import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { prepareDepositFile } from '../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/**
 * `{ fileName, mimeType, sizeBytes }`: one file's signed URL (`{ file, key, url, token }`, 201).
 * A PDF, JPG or PNG of 20 MB at most, 200 a deposit (400 `files: too_many`); 429 `daily_cap`
 * `bulk_files`.
 */
export const POST = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareDepositFile(database(), writer(), storage, params.id as string, {
        fileName: body.fileName,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
      }),
      201,
    )
  },
  { body: true },
)

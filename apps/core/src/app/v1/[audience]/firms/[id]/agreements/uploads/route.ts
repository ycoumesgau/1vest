import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../../../api/domain'
import { prepareAgreementUpload } from '../../../../../../../domain/remuneration/agreement-version'

export const dynamic = 'force-dynamic'

/** BO-51 « Enregistrer une nouvelle version », step 1: a signed URL for the signed agreement. */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await prepareAgreementUpload(database(), writer(), storage, params.id as string, {
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

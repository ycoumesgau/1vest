import { database } from '../../../../../api/context'
import {
  answer,
  documentStorage,
  num,
  route,
  storageUnavailable,
  str,
} from '../../../../../api/domain'
import { json } from '../../../../../api/handler'
import { prepareFundUpload } from '../../../../../domain/documents/fund-documents'
import { prepareUpload } from '../../../../../domain/documents/service'

export const dynamic = 'force-dynamic'

/**
 * Step 1 of an upload: a signed URL for a key `core` derives (security ADR, point 5), under a
 * holder or, for the back office, under a fund (#583).
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    // A holder's document, or a fund's (#583): exactly one of the two.
    const fundId = str(body, 'fundId')
    if ((fundId === undefined) === (body.holderId === undefined)) {
      return json(422, { error: 'one_attachment' })
    }
    if (fundId !== undefined) {
      return answer(
        await prepareFundUpload(database(), writer(), storage, {
          fundId,
          shareClassId: str(body, 'shareClassId') ?? null,
          mimeType: str(body, 'mimeType') ?? '',
          sizeBytes: num(body, 'sizeBytes') ?? 0,
        }),
        201,
      )
    }
    const holderId = str(body, 'holderId') ?? ''
    return answer(
      await prepareUpload(database(), writer(holderId), storage, {
        holderId,
        subscriptionId: str(body, 'subscriptionId') ?? null,
        investorFileId: str(body, 'investorFileId') ?? null,
        // The item the piece will answer: what lets an outside adviser upload it (#721 28.8).
        requirementId: str(body, 'requirementId') ?? null,
        mimeType: str(body, 'mimeType') ?? '',
        sizeBytes: num(body, 'sizeBytes') ?? 0,
      }),
      201,
    )
  },
  { body: true },
)

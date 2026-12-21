import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable, str } from '../../../../../api/domain'
import { fileEventNotice } from '../../../../../domain/events/notice'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Déposer un document », step 2: `fundId`, `shareClassId` (optional), the `key` of step
 * 1 and the notice's `title`; the bytes are checked and the notice filed among the fund's
 * documents, for an announcement or a confirmation to name.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    return answer(
      await fileEventNotice(database(), writer(), storage, {
        fundId: str(body, 'fundId') ?? '',
        shareClassId: str(body, 'shareClassId') ?? null,
        key: str(body, 'key') ?? '',
        title: str(body, 'title') ?? '',
      }),
      201,
    )
  },
  { body: true },
)

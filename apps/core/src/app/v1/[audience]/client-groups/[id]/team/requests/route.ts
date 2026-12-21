import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { fileRequest } from '../../../../../../../domain/institutional/team-request'

export const dynamic = 'force-dynamic'

/**
 * BO-34: the written request filed in the group's file, `{ key, mimeType, title, holderId? }`;
 * its `documentId` is the `evidenceDocumentId` of the change it asks.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await fileRequest(database(), writer(), storage, params.id as string, {
          key: body.key,
          mimeType: body.mimeType,
          title: body.title,
          holderId: body.holderId,
        }),
        201,
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

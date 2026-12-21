import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { sharePack } from '../../../../../../domain/meeting-packs/service'

export const dynamic = 'force-dynamic'

/**
 * « Partager dans l'espace du client » (PAR-71, rule 5): once read only (409); one document in
 * each chosen client's documents, each told; `{ documents, review }`, the review PAR-62 may
 * record when the purpose is « Point annuel » (rule 6). A household's pack takes `{ holderIds }`,
 * the members the adviser chose among `share.members` (D2 v167; 400 without one).
 */
export const POST = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await sharePack(database(), writer(), storage, params.id as string, {
          holderIds: body.holderIds,
        }),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

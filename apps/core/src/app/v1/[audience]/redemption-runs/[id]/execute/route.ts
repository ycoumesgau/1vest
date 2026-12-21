import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { executeRun } from '../../../../../../domain/redemptions/run'

export const dynamic = 'force-dynamic'

/**
 * « Exécuter les rachats » `{ demoNav? }`, once the NAV that follows the centralisation is
 * entered, or with the value entered for a guided journey's run (D3 v206). Each request
 * executed gets its notice in the store: 503 `storage_unavailable` without it, nothing executed.
 */
export const POST = route(
  async ({ params, writer, body }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await executeRun(database(), writer(), storage, params.id as string, {
          demoNav: body.demoNav,
        }),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

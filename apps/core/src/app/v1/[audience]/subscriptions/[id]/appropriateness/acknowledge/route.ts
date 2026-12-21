import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { acknowledgeResult } from '../../../../../../../domain/suitability/service'

export const dynamic = 'force-dynamic'

/**
 * The investor acknowledges the warning, or consents to go on with an ELTIF (INV-47): the consent
 * completes the suitability statement, generated again. `{ sustainability: true }`: she adapts
 * her sustainability preferences for this order, the fund not meeting them (#35).
 */
export const POST = route(
  async ({ body, params, writer }) => {
    try {
      return answer(
        await acknowledgeResult(database(), writer(), params.id as string, documentStorage(), {
          sustainability: body.sustainability === true,
        }),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: 'optional' },
)

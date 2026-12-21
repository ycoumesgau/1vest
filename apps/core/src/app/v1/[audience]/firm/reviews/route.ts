import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../api/domain'
import { StorageUnavailable } from '../../../../../domain/documents/storage'
import { recordReviews } from '../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/**
 * PAR-62 « Enregistrer la revue », « Marquer comme … le … »: `{ year, households: [{ id,
 * personIds? }], reviewedOn, outcome, channel, report? }`, the report a file dropped under the
 * firm's key (`{ key, mimeType, title }`).
 */
export const PUT = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await recordReviews(database(), writer(), storage, {
          year: body.year,
          households: body.households,
          reviewedOn: body.reviewedOn,
          outcome: body.outcome,
          channel: body.channel,
          report: body.report,
        }),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { recordHouseholdReviews } from '../../../../../../domain/households/file'

export const dynamic = 'force-dynamic'

/**
 * « Enregistrer une revue annuelle » from a household's file (D2 v148 `PAR-62-etats` state 3):
 * `{ personIds, reviewedOn, outcome, channel, report? }`, the report a file dropped under the
 * firm's key (`{ key, mimeType, title }`); `meetingPackId`, the « Point annuel » it is recorded
 * from (PAR-71 rule 6), whose « Date du rendez-vous » it then follows (D2 v182).
 */
export const PUT = route(
  async ({ body, writer, params }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await recordHouseholdReviews(database(), writer(), storage, params.id as string, {
          personIds: body.personIds,
          reviewedOn: body.reviewedOn,
          outcome: body.outcome,
          channel: body.channel,
          report: body.report,
          meetingPackId: body.meetingPackId,
        }),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

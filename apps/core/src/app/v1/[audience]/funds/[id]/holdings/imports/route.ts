import { database } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  later,
  route,
  storageUnavailable,
} from '../../../../../../../api/domain'
import { holdingsReader } from '../../../../../../../api/holdings-engines'
import { withoutSource } from '../../../../../../../domain/funds/service'
import { runImport, startImport } from '../../../../../../../domain/holdings/import'

export const dynamic = 'force-dynamic'
/** The reading of a report runs after the answer, within the request's life (D3 v151). */
export const maxDuration = 300

/**
 * BO-63 « Lire le document » (D3 v151): `{ documentId }`, a report of the fund not older than
 * its lines; 202 `{ id, documentId }`, the reading running after the answer, under the day's cap
 * of readings (429); 409 `reading` while another runs for the fund.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    const w = writer()
    const fundId = params.id as string
    const started = await startImport(database(), w, fundId, withoutSource(body))
    if (started.ok) {
      const reading = { id: started.value.id, documentId: started.value.documentId }
      // Its own instant: the reading's result is logged when it ends.
      later(() =>
        runImport(
          database(),
          { ...w, now: new Date() },
          storage,
          holdingsReader(),
          fundId,
          reading,
        ),
      )
    }
    return answer(started, 202)
  },
  { body: true },
)

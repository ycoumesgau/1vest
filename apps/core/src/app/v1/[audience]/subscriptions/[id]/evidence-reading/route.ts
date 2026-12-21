import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { readEvidence } from '../../../../../../domain/subscriptions/evidence-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * « Remplir pour le client » (#239, D2 PAR-33-remplir): `{ documentId }`, the evidence of the
 * origin of the funds the adviser dropped on the order, read. Answers the kind of document, the
 * origins and the details it proposes, and how many answers it gives (« n informations lues »);
 * 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readEvidence(database(), writer(), storage, paperEngine(), params.id as string, {
          documentId: str(body, 'documentId'),
        }),
      )
    } catch (e) {
      if (e instanceof ReadingUnavailable) return readingUnavailable()
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)

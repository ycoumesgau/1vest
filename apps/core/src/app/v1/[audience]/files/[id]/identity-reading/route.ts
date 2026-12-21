import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { readIdentity } from '../../../../../../domain/files/identity-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * « Identité », a new piece dropped first (« Pièce d'abord », INV-106): `{ documentId }`, its front
 * read. Answers `{ documentId, type, number, issuedOn, expiresOn, issuingCountry, civility,
 * lastName, firstNames, birthDate, birthPlace, birthCountry, nationality, read }`,
 * what the reading proposes (null where it read nothing certain) and how many fields it gives; 503
 * `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readIdentity(database(), writer(), storage, paperEngine(), params.id as string, {
          documentId: body.documentId,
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

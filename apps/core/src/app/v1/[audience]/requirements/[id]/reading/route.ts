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
import { readPiece } from '../../../../../../domain/files/piece-reading'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'

export const dynamic = 'force-dynamic'

/**
 * D3 v123 (BO-41 « Lecture automatique »): the piece of an item waiting for its decision, read.
 * Answers what was read and what it proposes (accept, or refuse for one of the panel's reasons,
 * with the rule applied); 503 `reading_unavailable` while no engine reads, 429 past the day's
 * cap of readings (`docs/adr/2026-11-30-piece-refusal.md`).
 */
export const POST = route(async ({ params, writer }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  try {
    return answer(
      await readPiece(database(), writer(), storage, paperEngine(), params.id as string),
    )
  } catch (e) {
    if (e instanceof ReadingUnavailable) return readingUnavailable()
    if (e instanceof StorageUnavailable) return storageUnavailable()
    throw e
  }
})

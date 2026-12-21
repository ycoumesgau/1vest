import { database } from '../../../../../../api/context'
import {
  answer,
  documentStorage,
  obj,
  paperEngine,
  readingUnavailable,
  route,
  storageUnavailable,
  str,
} from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { ReadingUnavailable } from '../../../../../../domain/subscriptions/paper-reading'
import { readReceived } from '../../../../../../domain/subscriptions/received-reading'

export const dynamic = 'force-dynamic'

/**
 * « Saisir pour le compte de » (D3 BO-21-saisir-envoye): `{ documentId }`, the e-mail or letter
 * the middle office filed for the order's holder, read, and `address`, what it entered, if any.
 * Answers the day it was sent, the new address, the mobile and the situation it gives (D3 v128),
 * a proof of address it carries, checked against her name and the address entered or read
 * (D3 v130), and how many fields it gives; 503 `reading_unavailable` while no engine reads.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await readReceived(database(), writer(), storage, paperEngine(), params.id as string, {
          documentId: str(body, 'documentId'),
          address: obj(body, 'address') ?? null,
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

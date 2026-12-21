import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { cancelDeposit } from '../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/** « Annuler le dépôt »: its files removed, `{ removed }`. */
export const POST = route(async ({ writer, params }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(await cancelDeposit(database(), writer(), storage, params.id as string))
})

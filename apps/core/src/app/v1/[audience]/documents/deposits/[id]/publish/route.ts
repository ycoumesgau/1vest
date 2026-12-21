import { database } from '../../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../../api/domain'
import { publishDeposit } from '../../../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/**
 * « Publier n documents », all or nothing: `{ documents, holders, notified }`, 201; 400
 * `files: not_accepted` while a file waits; 409 once closed.
 */
export const POST = route(async ({ writer, params }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(await publishDeposit(database(), writer(), storage, params.id as string), 201)
})

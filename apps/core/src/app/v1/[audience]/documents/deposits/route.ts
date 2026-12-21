import { database } from '../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../api/domain'
import { currentDeposit, openDeposit } from '../../../../../domain/documents/deposits'

export const dynamic = 'force-dynamic'

/**
 * BO-71 « Dépôt en masse »: the caller's open deposit with its files, the uncertain readings
 * first, or `{ deposit: null }`; one left 30 days is cancelled first (D3 v202).
 */
export const GET = route(async ({ writer }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(await currentDeposit(database(), writer(), storage))
})

/** Opens the caller's deposit, or answers the one open: `{ deposit }`, 201. */
export const POST = route(async ({ writer }) => {
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  return answer(await openDeposit(database(), writer(), storage), 201)
})

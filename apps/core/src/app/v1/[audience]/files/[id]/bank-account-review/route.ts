import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { bankAccountReview } from '../../../../../../domain/files/account-review'

export const dynamic = 'force-dynamic'

/**
 * D3 v119 BO-41-compte: an account changed on an approved file, as the middle office reviews it:
 * the two accounts, what was kept of the RIB's reading, the five checks, the orders waiting.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await bankAccountReview(database(), rights, params.id as string)),
)

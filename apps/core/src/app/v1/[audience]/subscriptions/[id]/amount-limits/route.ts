import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { amountLimits } from '../../../../../../domain/subscriptions/amount-limits'

export const dynamic = 'force-dynamic'

/**
 * PAR-31 step 2, INV-52 (#897): the order's least and most amounts on their basis, the fund's
 * floor, and a class without distribution fee, said before any entry.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await amountLimits(database(), rights, params.id as string)),
)

import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getPayment } from '../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** One payment of a subscription the session reads (foundations 9). */
export const GET = route(async ({ rights, params }) =>
  answer(await getPayment(database(), rights, params.id as string)),
)

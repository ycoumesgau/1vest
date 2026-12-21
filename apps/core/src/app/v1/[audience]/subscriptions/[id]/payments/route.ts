import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listPayments } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The payments of a subscription, newest first (a rejected one and the one expected after). */
export const GET = route(async ({ rights, params }) =>
  answer(await listPayments(database(), rights, params.id as string)),
)

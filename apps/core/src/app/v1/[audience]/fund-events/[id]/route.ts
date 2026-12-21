import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { getFundEvent } from '../../../../../domain/events/reads'

export const dynamic = 'force-dynamic'

/** BO-82, one event: its facts, its notice and, once confirmed, each holder's amount and payment. */
export const GET = route(async ({ rights, params }) =>
  answer(await getFundEvent(database(), rights, params.id as string)),
)

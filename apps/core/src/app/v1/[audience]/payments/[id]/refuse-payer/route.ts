import { database } from '../../../../../../api/context'
import { answer, route, str } from '../../../../../../api/domain'
import { refusePayer } from '../../../../../../domain/payments/service'

export const dynamic = 'force-dynamic'

/** Compliance refuses another payer, with its reason; the middle office sends it back (BO-80). */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(await refusePayer(database(), writer(), params.id as string, str(body, 'reason') ?? '')),
  { body: true },
)

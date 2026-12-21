import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { payStatement } from '../../../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Payer »: a simulated outgoing transfer to the firm's checked account. */
export const POST = route(async ({ params, writer }) =>
  answer(await payStatement(database(), writer(), params.id as string)),
)

import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { refuseInvoice } from '../../../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Refuser la facture »: the firm's deposited invoice refused, the reason sent to it. */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(await refuseInvoice(database(), writer(), params.id as string, body ?? {})),
  { body: true },
)

import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { validateInvoice } from '../../../../../../../../domain/remuneration/service'

export const dynamic = 'force-dynamic'

/** PAR-53 « Valider la facture »: the invoice 1vest drew up in the firm's name, accepted. */
export const POST = route(async ({ params, writer }) =>
  answer(await validateInvoice(database(), writer(), params.id as string)),
)

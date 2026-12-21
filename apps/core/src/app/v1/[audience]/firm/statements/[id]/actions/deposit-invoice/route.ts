import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { depositInvoice } from '../../../../../../../../domain/remuneration/billing'

export const dynamic = 'force-dynamic'

/**
 * PAR-53 « Déposer ma facture »: `{ documentId, number, amount }`, the firm's own invoice in place
 * of 1vest's; its amount, in cents with tax, must be the statement's (400 `amount: mismatch`).
 */
export const POST = route(
  async ({ body, params, writer }) =>
    answer(
      await depositInvoice(database(), writer(), params.id as string, {
        documentId: body.documentId,
        number: body.number,
        amount: body.amount,
      }),
    ),
  { body: true },
)

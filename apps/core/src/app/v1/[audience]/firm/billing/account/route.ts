import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { changeBillingAccount } from '../../../../../../domain/remuneration/billing'

export const dynamic = 'force-dynamic'

/**
 * PAR-60 « Changer de compte » « Confirmer »: `{ documentId, iban, code }`, the new account once
 * the code is checked. It reads « À vérifier » until 1vest checks it.
 */
export const PUT = route(
  async ({ body, writer }) =>
    answer(
      await changeBillingAccount(
        database(),
        writer(),
        { documentId: body.documentId, iban: body.iban },
        body.code,
        authConfig().secret,
      ),
    ),
  { body: true },
)

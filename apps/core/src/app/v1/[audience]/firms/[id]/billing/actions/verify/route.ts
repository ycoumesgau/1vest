import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { verifyBillingAccount } from '../../../../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/**
 * BO-84: the firm's new billing account checked against its RIB by 1vest; `iban` is the account
 * the staff read (409 `wrong_status` `changed` once the firm changed it since).
 */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(await verifyBillingAccount(database(), writer(), params.id as string, body ?? {})),
  { body: true },
)

import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { refuseBillingAccount } from '../../../../../../../../domain/remuneration/backoffice'

export const dynamic = 'force-dynamic'

/** BO-84 « Refuser le compte »: the firm's new account refused, the reason sent to its head. */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(await refuseBillingAccount(database(), writer(), params.id as string, body ?? {})),
  { body: true },
)

import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { confirmEmailChange } from '../../../../../../domain/account/email-change'

export const dynamic = 'force-dynamic'

/** `{ code }`: the code received at the new address; the account's address becomes it. */
export const POST = route(
  async ({ body, writer }) => {
    const { secret, mailbox } = authConfig()
    return answer(
      await confirmEmailChange(database(), writer(), body, { secret, mailbox: mailbox ?? '' }),
    )
  },
  { body: true },
)

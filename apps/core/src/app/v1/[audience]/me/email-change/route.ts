import { authConfig, database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { requestEmailChange } from '../../../../../domain/account/email-change'

export const dynamic = 'force-dynamic'

/** INV-100 « Changer d'e-mail » `{ email }`: a code to the new address; 201 `{ to, expiresAt }`. */
export const POST = route(
  async ({ body, writer }) => {
    const { secret, mailbox } = authConfig()
    const asked = await requestEmailChange(database(), writer(), body, {
      secret,
      mailbox: mailbox ?? '',
    })
    if (!asked.ok) return answer(asked)
    // The code itself never leaves in the answer.
    return answer(
      { ok: true, value: { to: asked.value.to, expiresAt: asked.value.expiresAt } },
      201,
    )
  },
  { body: true },
)

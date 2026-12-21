import { database, invitationConfig } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { inviteForUpdate } from '../../../../../../domain/files/remind'

export const dynamic = 'force-dynamic'

/**
 * « Inviter Corentin Mercadier » (D2 v175 `PAR-26-suite` state 10): an adviser invites to their
 * space a client they entered and never invited, with a message about the update.
 */
export const POST = route(
  async ({ writer, params, body }) =>
    answer(
      await inviteForUpdate(
        database(),
        writer(),
        params.id as string,
        { message: body.message, locale: body.locale, email: body.email },
        invitationConfig(),
      ),
    ),
  { body: true },
)

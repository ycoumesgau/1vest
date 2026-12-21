import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { resendClientInvitation } from '../../../../../../../domain/files/remind'

export const dynamic = 'force-dynamic'

/**
 * « Renvoyer l'invitation » in PAR-21's « Contact » block (D2 v178 `PAR-26-suite` state 15 a):
 * the client's open invitation sent again, by PAR-26's 48 hours.
 */
export const POST = route(async ({ writer, params }) =>
  answer(
    await resendClientInvitation(database(), writer(), params.id as string, invitationConfig()),
  ),
)

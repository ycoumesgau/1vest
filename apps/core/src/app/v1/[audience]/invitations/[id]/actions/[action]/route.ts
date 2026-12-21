import { authConfig, database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { cancelInvitation } from '../../../../../../../domain/institutional/team'
import { confirmationOf } from '../../../../../../../domain/institutional/team-input'
import { declineIntroduction } from '../../../../../../../domain/introductions/service'
import { manage } from '../../../../../../../domain/invitations/service'

export const dynamic = 'force-dynamic'

/**
 * BO-23: an invitation's link sent again, or revoked. `decline`: a client declines in her space
 * the invitation of a firm 1vest proposed her (#253). From the back office, revoking an LP
 * team's invitation (BO-34) carries its reason (`reason`). From the investor portal, `revoke` is an
 * LP team's « Annuler l'invitation », confirmed by the code (`code`).
 */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const action = params.action
    if (action === 'decline') {
      return answer(await declineIntroduction(database(), writer(), params.id as string))
    }
    if (action !== 'resend' && action !== 'revoke') return notFound()
    // INV-72 « Annuler l'invitation »: a team administrator confirms it with a code.
    if (action === 'revoke' && rights.audience === 'investor') {
      return answer(
        await cancelInvitation(
          database(),
          writer(),
          invitationConfig(),
          params.id as string,
          confirmationOf(body),
          authConfig().secret,
        ),
      )
    }
    const reason = typeof body.reason === 'string' ? body.reason : null
    return answer(
      await manage(database(), writer(), invitationConfig(), params.id as string, action, reason),
    )
  },
  { body: true },
)

import { authConfig, database, invitationConfig } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { inviteToTeam } from '../../../../domain/institutional/team'
import { confirmationOf, memberOf } from '../../../../domain/institutional/team-input'

export const dynamic = 'force-dynamic'

/**
 * E4 (INV-72, BO-34): a colleague invited on the group or an entity, or an outside adviser on one
 * subscription until a date. The team administrator confirms it with the code sent for it
 * (`code`, asked at `…/client-groups/{id}/team/code`); from the back office, with a reason and
 * the LP's written request.
 */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await inviteToTeam(
        database(),
        writer(),
        invitationConfig(),
        memberOf(body),
        confirmationOf(body),
        authConfig().secret,
      ),
      201,
    ),
  { body: true },
)

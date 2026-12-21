import { authConfig, database, invitationConfig } from '../../../../../../../api/context'
import { answer, type Input, obj, route, shown, str } from '../../../../../../../api/domain'
import { json } from '../../../../../../../api/handler'
import { requestTeamCode, type TeamAct } from '../../../../../../../domain/institutional/team'
import { memberOf, rightTo } from '../../../../../../../domain/institutional/team-input'

export const dynamic = 'force-dynamic'

/**
 * INV-72 « Vous confirmerez par un code reçu par e-mail »: the code for one change of the team,
 * sealed for it. `{ act: 'invite', member }`, `{ act: 'change', grantId, to }` or
 * `{ act: 'end', grantId }`, `{ act: 'cancel_invitation', invitationId }`. Answers the masked address and the end of validity, never the code.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const act = actOf(body)
    if (!act)
      return json(400, { error: 'invalid', fields: { act: 'invite|change|end|cancel_invitation' } })
    return answer(
      shown(
        await requestTeamCode(
          database(),
          writer(),
          invitationConfig(),
          params.id as string,
          act,
          authConfig().secret,
        ),
        ({ to, expiresAt }) => ({ to, expiresAt }),
      ),
      201,
    )
  },
  { body: true },
)

function actOf(body: Input): TeamAct | null {
  const kind = str(body, 'act')
  if (kind === 'invite') return { kind, member: memberOf(obj(body, 'member') ?? {}) }
  const grantId = str(body, 'grantId') ?? ''
  if (kind === 'end') return { kind, grantId }
  if (kind === 'cancel_invitation') return { kind, invitationId: str(body, 'invitationId') ?? '' }
  if (kind === 'change') return { kind, grantId, to: rightTo(obj(body, 'to') ?? {}) }
  return null
}

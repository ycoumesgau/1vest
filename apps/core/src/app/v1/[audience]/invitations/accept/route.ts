import { database, invitationConfig } from '../../../../../api/context'
import { answer, obj, route, str } from '../../../../../api/domain'
import { acceptIntroduction } from '../../../../../domain/introductions/service'
import { type Acceptance, accept } from '../../../../../domain/invitations/service'

export const dynamic = 'force-dynamic'

/**
 * INV-03: the invited person, signed in with a code sent to the invited address, takes the
 * invitation; an LP's contact takes the file or hands it over. `{ invitationId }`: a client
 * accepts in her space the invitation of a firm 1vest proposed her (#253).
 */
export const POST = route(
  async ({ body, writer }) => {
    const invitationId = str(body, 'invitationId')
    if (invitationId !== undefined && body.token === undefined) {
      return answer(await acceptIntroduction(database(), writer(), invitationId))
    }
    const choice = str(body, 'choice')
    const handover = obj(body, 'handover')
    return answer(
      await accept(database(), writer(), invitationConfig(), {
        token: str(body, 'token') ?? '',
        choice: choice === 'take' || choice === 'hand_over' ? choice : undefined,
        name: str(body, 'name'),
        position: str(body, 'position'),
        handover: handover
          ? {
              email: typeof handover.email === 'string' ? handover.email : '',
              name: typeof handover.name === 'string' ? handover.name : '',
              outside: handover.outside === true,
              endsOn: typeof handover.endsOn === 'string' ? handover.endsOn : null,
              message: typeof handover.message === 'string' ? handover.message : null,
            }
          : undefined,
      } satisfies Acceptance),
    )
  },
  { body: true },
)

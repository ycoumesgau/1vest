import { database, invitationConfig } from '../../../../../api/context'
import { answer, route, str } from '../../../../../api/domain'
import { inviteAdviser } from '../../../../../domain/invitations/service'

export const dynamic = 'force-dynamic'

/** PAR-60 « Inviter un conseiller » `{ name, email, role, locale? }`: E4 to the partner portal. */
export const POST = route(
  async ({ body, writer }) => {
    const role = str(body, 'role')
    return answer(
      await inviteAdviser(database(), writer(), invitationConfig(), {
        adviserFirmId: str(body, 'firmId') ?? null,
        name: str(body, 'name') ?? '',
        email: str(body, 'email') ?? '',
        role: role === 'adviser' || role === 'firm_admin' ? role : ('' as 'adviser'),
        locale: str(body, 'locale') === 'en' ? 'en' : 'fr',
      }),
      201,
    )
  },
  { body: true },
)

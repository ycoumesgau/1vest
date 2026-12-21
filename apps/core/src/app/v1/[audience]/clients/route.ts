import { database, invitationConfig } from '../../../../api/context'
import { answer, route, str } from '../../../../api/domain'
import { createClient, type NewClient } from '../../../../domain/invitations/service'

export const dynamic = 'force-dynamic'

/** PAR-22: a new client of the adviser's firm; « inviter le client » sends E2. */
export const POST = route(
  async ({ body, writer }) => {
    const locale = str(body, 'locale')
    const entryMode = str(body, 'entryMode')
    return answer(
      await createClient(database(), writer(), invitationConfig(), {
        entryMode: (entryMode ?? '') as NewClient['entryMode'],
        civility: str(body, 'civility') ?? '',
        firstNames: str(body, 'firstNames') ?? '',
        lastName: str(body, 'lastName') ?? '',
        birthDate: str(body, 'birthDate') ?? null,
        email: str(body, 'email') ?? '',
        mobilePhone: str(body, 'mobilePhone') ?? '',
        referentAdviserId: str(body, 'referentAdviserId') ?? null,
        adviserFirmId: str(body, 'adviserFirmId') ?? null,
        locale: locale === 'en' ? 'en' : 'fr',
        message: str(body, 'message') ?? null,
        householdId: str(body, 'householdId') ?? null,
        readingOf: str(body, 'readingOf') ?? null,
      }),
      201,
    )
  },
  { body: true },
)

import { database, invitationConfig } from '../../../../api/context'
import { answer, nullableNum, obj, route, shown, str } from '../../../../api/domain'
import {
  inviteInstitutional,
  readInvitations,
} from '../../../../domain/institutional/lp-invitations'
import { shownSubscription } from '../../../../domain/reads'

export const dynamic = 'force-dynamic'

/**
 * BO-23 « Inviter un investisseur institutionnel », the sales side's: the groups and their
 * contacts, the open institutional funds, and « Invitations envoyées ».
 */
export const GET = route(async ({ rights }) =>
  answer(await readInvitations(database(), rights, invitationConfig())),
)

/**
 * « Envoyer l'invitation »: `clientGroupId` or `newGroupName`, `fundId`, `amount` (minor units,
 * optional), `subscriptionId` (an « À inviter » row's), `contact` {name, email, position},
 * `message`. The start link (E3) is sent in the same transaction.
 */
export const POST = route(
  async ({ body, rights, writer }) => {
    const contact = obj(body, 'contact')
    const field = (key: string) =>
      contact && typeof contact[key] === 'string' ? (contact[key] as string) : undefined
    return answer(
      shown(
        await inviteInstitutional(database(), writer(), invitationConfig(), {
          clientGroupId: str(body, 'clientGroupId') ?? null,
          newGroupName: str(body, 'newGroupName') ?? null,
          fundId: str(body, 'fundId') ?? null,
          amount: nullableNum(body, 'amount'),
          subscriptionId: str(body, 'subscriptionId') ?? null,
          contact: contact
            ? { name: field('name'), email: field('email'), position: field('position') }
            : null,
          message: str(body, 'message') ?? null,
          locale: str(body, 'locale') === 'en' ? 'en' : 'fr',
        }),
        (v) => ({ ...v, subscription: shownSubscription(rights, v.subscription) }),
      ),
      201,
    )
  },
  { body: true },
)

import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { shownSubscription } from '../../../../../../domain/reads'
import { openKid } from '../../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/** The investor opened the KID of the class (INV-51), in its version. */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await openKid(database(), writer(), params.id as string, str(body, 'version') ?? ''),
        (sub) => shownSubscription(rights, sub),
      ),
    ),
  { body: true },
)

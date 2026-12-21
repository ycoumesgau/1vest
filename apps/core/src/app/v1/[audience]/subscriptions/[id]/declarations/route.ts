import { database } from '../../../../../../api/context'
import { answer, route, shown, strings } from '../../../../../../api/domain'
import { shownSubscription } from '../../../../../../domain/reads'
import { acceptDeclarations } from '../../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/** The investor accepts groups of declarations; never on behalf. */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await acceptDeclarations(
          database(),
          writer(),
          params.id as string,
          strings(body, 'groups') ?? [],
        ),
        (sub) => shownSubscription(rights, sub),
      ),
    ),
  { body: true },
)

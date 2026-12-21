import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import { openFundDocument } from '../../../../../../domain/institutional/documents'
import { shownSubscription } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** A person of the LP team opened one of the fund's documents (INV-67), in its version. */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await openFundDocument(database(), writer(), params.id as string, {
          category: str(body, 'category'),
          version: str(body, 'version'),
        }),
        (sub) => shownSubscription(rights, sub),
      ),
    ),
  { body: true },
)

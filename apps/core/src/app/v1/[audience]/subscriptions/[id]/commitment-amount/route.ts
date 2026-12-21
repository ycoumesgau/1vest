import { database } from '../../../../../../api/context'
import { answer, route, shown } from '../../../../../../api/domain'
import { shownSubscription } from '../../../../../../domain/reads'
import { setCommitmentAmount } from '../../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/**
 * INV-67 « Montant de l'engagement »: `{ amount }` in minor units, set by the LP team's preparer
 * while the commitment is open and nobody has signed; the group's sales contact is told.
 */
export const PUT = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await setCommitmentAmount(database(), writer(), params.id as string, body.amount),
        (sub) => shownSubscription(rights, sub),
      ),
    ),
  { body: true },
)

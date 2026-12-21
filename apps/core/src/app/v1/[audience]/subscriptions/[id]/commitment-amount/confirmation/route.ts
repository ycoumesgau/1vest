import { database } from '../../../../../../../api/context'
import { answer, route, shown } from '../../../../../../../api/domain'
import { shownSubscription } from '../../../../../../../domain/reads'
import { unconfirmCommitmentAmount } from '../../../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/**
 * INV-67's checkbox unticked (#721 point 26.2): the team's confirmation of 1vest's amount is
 * withdrawn, until the first signature. It is given by `PUT commitment-amount` with that amount.
 */
export const DELETE = route(async ({ params, rights, writer }) =>
  answer(
    shown(await unconfirmCommitmentAmount(database(), writer(), params.id as string), (sub) =>
      shownSubscription(rights, sub),
    ),
  ),
)

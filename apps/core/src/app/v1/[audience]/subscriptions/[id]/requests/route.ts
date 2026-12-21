import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { listSubscriptionRequests } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The requests of a subscription, open ones first, each answered at `requests/{id}/answer`. */
export const GET = route(async ({ rights, params }) =>
  answer(await listSubscriptionRequests(database(), rights, params.id as string)),
)

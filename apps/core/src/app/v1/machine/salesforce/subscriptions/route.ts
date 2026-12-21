import { database, invitationConfig } from '../../../../../api/context'
import { answer } from '../../../../../api/domain'
import { machineRoute } from '../../../../../api/machine'
import { startFromOpportunity } from '../../../../../domain/salesforce/service'

export const dynamic = 'force-dynamic'

/**
 * #390: an institutional subscription from a Salesforce opportunity, idempotent on its id.
 * 201 `{ subscriptionId, reference, status, clientGroupId }` when made, 200 when it was already;
 * 400 `accountOwner: unknown` when no sales user has that address; 409 `taken` for an account id
 * another record holds.
 */
export const POST = machineRoute(
  'salesforce',
  'subscriptions.start',
  async ({ service, body }) => {
    const outcome = await startFromOpportunity(database(), service, body, invitationConfig())
    if (!outcome.ok) return answer(outcome)
    return answer({ ok: true, value: outcome.value.started }, outcome.value.created ? 201 : 200)
  },
  { body: true },
)

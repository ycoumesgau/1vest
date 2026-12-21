import { database } from '../../../../api/context'
import { answer, route, UUID } from '../../../../api/domain'
import { json } from '../../../../api/handler'
import { listPaymentsOf } from '../../../../domain/reads/payments-of'

export const dynamic = 'force-dynamic'

/**
 * The payments of several subscriptions, `?subscriptions=<id>,<id>` (BO-80's list, #1126):
 * `{ items: { [subscriptionId]: Payment[] } }`, as `subscriptions/[id]/payments` reads each;
 * a subscription the session may not read is left out.
 */
export const GET = route(async ({ rights, query }) => {
  const ids = (query.get('subscriptions') ?? '').split(',').filter(Boolean)
  if (ids.some((id) => !UUID.test(id)))
    return json(400, { error: 'invalid', fields: { subscriptions: 'invalid' } })
  return answer(await listPaymentsOf(database(), rights, ids))
})

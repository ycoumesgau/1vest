import { database } from '../../../../api/context'
import { answer, nullableNum, page, route, shown, str, UUID } from '../../../../api/domain'
import { invalid } from '../../../../domain/outcome'
import { listSubscriptions, shownSubscription } from '../../../../domain/reads'
import {
  createDraft,
  createInstitutional,
  type Subscription,
} from '../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/**
 * What the session reads; `?owned=true` for what it owns now, `?holderId=` for one holder's
 * orders. Each row names its holder, fund, class, adviser and firm.
 */
export const GET = route(async ({ rights, query }) => {
  const holderId = query.get('holderId')
  if (holderId !== null && !UUID.test(holderId)) return answer(invalid({ holderId: 'uuid' }))
  return answer(
    await listSubscriptions(database(), rights, {
      ...page(query),
      owned: query.get('owned') === 'true',
      holderId,
    }),
  )
})

/** Opens a retail draft for a holder (7.1), or an institutional subscription for a group. */
export const POST = route(
  async ({ body, rights, writer }) => {
    const as = (sub: Subscription) => shownSubscription(rights, sub)
    const clientGroupId = str(body, 'clientGroupId')
    if (clientGroupId !== undefined) {
      // BO-23: an institutional subscription, for a client group, before its vehicle.
      return answer(
        shown(
          await createInstitutional(database(), writer(), {
            clientGroupId,
            fundId: str(body, 'fundId') ?? '',
            amount: nullableNum(body, 'amount'),
            shareClassId: str(body, 'shareClassId') ?? null,
          }),
          as,
        ),
        201,
      )
    }
    const holderId = str(body, 'holderId') ?? ''
    return answer(
      shown(
        await createDraft(database(), writer(holderId), {
          holderId,
          shareClassId: str(body, 'shareClassId') ?? '',
          amount: nullableNum(body, 'amount'),
          entryFeeBp: nullableNum(body, 'entryFeeBp'),
        }),
        as,
      ),
      201,
    )
  },
  { body: true },
)

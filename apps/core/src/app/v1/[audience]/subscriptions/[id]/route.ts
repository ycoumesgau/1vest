import { database } from '../../../../../api/context'
import { answer, nullableNum, obj, route, shown, str } from '../../../../../api/domain'
import { forHolderOf } from '../../../../../api/subjects'
import { getSubscription, shownSubscription } from '../../../../../domain/reads'
import { deleteDraft, fill } from '../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

/** A subscription as its reader may see it, with its holder, fund, share class and steps. */
export const GET = route(async ({ rights, params }) =>
  answer(await getSubscription(database(), rights, params.id as string)),
)

/** Fills the fields the status allows. */
export const PATCH = route(
  async ({ body, params, rights, writer }) => {
    const id = params.id as string
    const holdingForm = str(body, 'holdingForm')
    return answer(
      shown(
        await fill(database(), writer(await forHolderOf('subscription', id)), id, {
          amount: nullableNum(body, 'amount'),
          entryFeeBp: nullableNum(body, 'entryFeeBp'),
          holdingForm:
            holdingForm === 'pure_registered' || holdingForm === 'administered_registered'
              ? holdingForm
              : undefined,
          answers: obj(body, 'answers'),
          evidence: obj(body, 'evidence'),
          reason: str(body, 'reason'),
        }),
        (sub) => shownSubscription(rights, sub),
      ),
    )
  },
  { body: true },
)

/** Deletes a draft, by its initiator. */
export const DELETE = route(async ({ params, writer }) =>
  answer(await deleteDraft(database(), writer(), params.id as string)),
)

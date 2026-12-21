import { database } from '../../../../../../api/context'
import { answer, route, shown, str } from '../../../../../../api/domain'
import {
  addRequirement,
  listOrderRequirements,
  shownRequirement,
} from '../../../../../../domain/files/requirements'

export const dynamic = 'force-dynamic'

/** The items asked of this order (the evidence of the origin of the funds, INV-53). */
export const GET = route(async ({ params, rights }) =>
  answer(await listOrderRequirements(database(), rights, params.id as string)),
)

/** The middle office asks one more item of the order, with its reason. */
export const POST = route(
  async ({ body, params, rights, writer }) =>
    answer(
      shown(
        await addRequirement(
          database(),
          writer(),
          { subscriptionId: params.id as string },
          { kind: str(body, 'kind') ?? '', reason: str(body, 'reason') ?? '' },
        ),
        (item) => shownRequirement(rights, item),
      ),
      201,
    ),
  { body: true },
)

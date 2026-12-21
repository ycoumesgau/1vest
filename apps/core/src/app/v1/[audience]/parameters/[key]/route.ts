import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { updateParameter } from '../../../../../domain/parameters/service'

export const dynamic = 'force-dynamic'

/** BO-94: one parameter changed, `{ value }`, logged with its author. */
export const PUT = route(
  async ({ body, params, writer }) =>
    answer(await updateParameter(database(), writer(), params.key as string, body.value)),
  { body: true, ids: [] },
)

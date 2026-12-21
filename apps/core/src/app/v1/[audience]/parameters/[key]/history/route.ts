import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { parameterHistory } from '../../../../../../domain/parameters/service'

export const dynamic = 'force-dynamic'

/** BO-94 « Derniers changements »: a parameter's changes, newest first (#253). */
export const GET = route(
  async ({ params, writer }) =>
    answer(await parameterHistory(database(), writer(), params.key as string)),
  { ids: [] },
)

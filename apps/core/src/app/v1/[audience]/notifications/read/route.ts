import { database } from '../../../../../api/context'
import { answer, route, strings } from '../../../../../api/domain'
import { markRead } from '../../../../../domain/notifications/service'

export const dynamic = 'force-dynamic'

/** Marks the session's own notifications read. */
export const POST = route(
  async ({ body, rights }) =>
    answer(await markRead(database(), rights, strings(body, 'ids') ?? [])),
  { body: true },
)

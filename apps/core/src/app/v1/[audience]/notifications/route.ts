import { database } from '../../../../api/context'
import { answer, page, route } from '../../../../api/domain'
import { listNotifications } from '../../../../domain/reads'

export const dynamic = 'force-dynamic'

/** The signed-in user's notifications, newest first, a page at a time. */
export const GET = route(async ({ rights, query }) =>
  answer(await listNotifications(database(), rights, page(query))),
)

import { database } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { readFeedLink } from '../../../../../../../domain/events/feed'

export const dynamic = 'force-dynamic'

/** The window's code as the phone left it: `waiting`, `used`, `expired` or `replaced`. */
export const GET = route(async ({ rights, params }) =>
  answer(await readFeedLink(database(), rights, params.id ?? '')),
)

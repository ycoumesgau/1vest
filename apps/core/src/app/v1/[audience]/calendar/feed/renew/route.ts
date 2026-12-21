import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { renewFeed } from '../../../../../../domain/events/feed'

export const dynamic = 'force-dynamic'

/** « Régénérer le lien » (calendar feed ADR): the old address ends, a new one is made. */
export const POST = route(async ({ rights }) =>
  answer(await renewFeed(database(), rights, authConfig().secret), 201),
)

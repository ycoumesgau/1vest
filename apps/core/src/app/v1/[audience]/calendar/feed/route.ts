import { authConfig, database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { openFeed } from '../../../../../domain/events/feed'

export const dynamic = 'force-dynamic'

/**
 * INV-27 and PAR-27 « Ajouter à mon agenda » (calendar feed ADR): the session's live feed, made
 * at the first opening of the window → `{ token, createdAt, readAt }`. The back office has none.
 */
export const POST = route(async ({ rights }) =>
  answer(await openFeed(database(), rights, authConfig().secret)),
)

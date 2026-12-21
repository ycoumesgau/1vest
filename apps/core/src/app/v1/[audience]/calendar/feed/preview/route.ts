import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { previewFeed } from '../../../../../../domain/events/feed'

export const dynamic = 'force-dynamic'

/**
 * « Ce que votre agenda affichera » (calendar feed ADR): the feed's first coming entries and the
 * other kinds to come, in the page's language → `{ entries, more }`. The back office has none.
 */
export const GET = route(async ({ rights, query }) =>
  answer(await previewFeed(database(), rights, query.get('locale') === 'en' ? 'en' : 'fr')),
)

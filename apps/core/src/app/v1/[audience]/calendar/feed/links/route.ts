import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { createFeedLink } from '../../../../../../domain/events/feed'

export const dynamic = 'force-dynamic'

/**
 * « Sur votre téléphone » (calendar feed ADR): the QR code's link, ten minutes and once →
 * `{ id, token, expiresAt }`. The person's earlier links stop.
 */
export const POST = route(async ({ rights }) =>
  answer(await createFeedLink(database(), rights, authConfig().secret), 201),
)

import { authConfig, database, fromPortal } from '../../../../api/context'
import { json, notFound } from '../../../../api/handler'
import { spendFeedLink } from '../../../../domain/events/feed'

export const dynamic = 'force-dynamic'
/**
 * Methods of this route open to an anonymous caller (calendar feed ADR): the QR code of
 * « Ajouter à mon agenda », scanned, through a portal's server only (`PORTAL_KEY`). Its token
 * comes in the `x-feed-token` header; it spends the link and answers the feed's token, which the
 * portal turns into a `webcal://` redirection.
 */
export const anonymous = ['POST'] as const

/** Spends a calendar link and answers its feed's token (portal's server only). */
export async function POST(request: Request) {
  if (!fromPortal(request)) return notFound()
  const used = await spendFeedLink(
    database(),
    authConfig().secret,
    request.headers.get('x-feed-token') ?? '',
  )
  return used.ok ? json(200, used.value) : notFound()
}

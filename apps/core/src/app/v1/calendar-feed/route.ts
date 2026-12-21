import { authConfig, clientIp, database, fromPortal } from '../../../api/context'
import { json, notFound } from '../../../api/handler'
import { readFeed } from '../../../domain/events/feed'

export const dynamic = 'force-dynamic'
/**
 * Methods of this route open to an anonymous caller (calendar feed ADR): a subscribed calendar,
 * through a portal's server only (`PORTAL_KEY`). The token comes in the `x-feed-token` header,
 * never in the path, so that `core`'s request logs never hold it; it opens no session.
 */
export const anonymous = ['GET'] as const

/** The person's calendar file (`text/calendar`); an ended feed's one empty answer; else 404. */
export async function GET(request: Request) {
  if (!fromPortal(request)) return notFound()
  // The portal that asks (calendar feed ADR): each serves its own audience's feeds only.
  const audience = request.headers.get('x-feed-audience')
  if (audience !== 'investor' && audience !== 'partner') return notFound()
  const config = authConfig()
  const read = await readFeed(database(), {
    secret: config.secret,
    token: request.headers.get('x-feed-token') ?? '',
    ip: clientIp(request),
    portalUrls: config.portalUrls,
    audience,
  })
  if (!read.ok) return read.status === 429 ? json(429, { error: 'too_many_requests' }) : notFound()
  return new Response(read.value.body, {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-feed-audience': read.value.audience,
    },
  })
}

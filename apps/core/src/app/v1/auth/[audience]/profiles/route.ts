import { z } from 'zod'
import { authConfig, clientIp, database, fromPortal } from '../../../../../api/context'
import { audienceOf, body, json, notFound, type RouteContext } from '../../../../../api/handler'
import { inVisitor } from '../../../../../api/visitor'
import { listProfiles, openProfile, profilesEnabled } from '../../../../../domain/auth/demo'

export const dynamic = 'force-dynamic'
/**
 * Methods of this route open to an anonymous caller (auth ADR: the named list). Both answer only
 * a portal's server (`PORTAL_KEY`), and only where `DEMO_PROFILES` is `on`: a 404 otherwise.
 */
export const anonymous = ['GET', 'POST'] as const

const closed = (request: Request) => !profilesEnabled() || !fromPortal(request)

/** The demo profiles the sign-in of this audience shows (INV-01, PAR-01, BO-01). */
export async function GET(request: Request, context: RouteContext) {
  const audience = await audienceOf(context)
  if (!audience || closed(request)) return notFound()
  return json(200, { items: await listProfiles(database(), audience) })
}

const Input = z.object({ profile: z.string().min(1).max(60) })

/** Opens a session of this audience for one of its demo profiles, with no code (D1 INV-01). */
async function post(request: Request, context: RouteContext) {
  const audience = await audienceOf(context)
  if (!audience || closed(request)) return notFound()
  const input = Input.safeParse(await body(request))
  if (!input.success) return json(400, { error: 'invalid_request' })
  const result = await openProfile(database(), authConfig(), {
    audience,
    key: input.data.profile,
    ip: clientIp(request),
    userAgent: request.headers.get('user-agent'),
  })
  if (result.status === 'limited') return json(429, { error: 'too_many_requests' })
  if (result.status !== 'opened') return json(400, { error: result.status })
  return json(201, { token: result.token, expiresAt: result.expiresAt.toISOString() })
}

/** Inside the browser's visitor context (guided journeys ADR, point D). */
export const POST = inVisitor(post)

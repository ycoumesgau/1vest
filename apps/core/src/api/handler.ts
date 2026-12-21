import { loadRights, type Rights } from '../domain/access/authorize'
import { type Audience, authenticate } from '../domain/auth/signIn'
import { authConfig, database, isAudience } from './context'
import { visiting, withoutMarks } from './visitor'

export type RouteContext = { params: Promise<Record<string, string>> }

export const json = (status: number, body: unknown) => Response.json(body, { status })
export const unauthenticated = () => json(401, { error: 'unauthenticated' })
export const notFound = () => json(404, { error: 'not_found' })

export function bearer(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(header)
  return match?.[1] ?? null
}

/** The route's audience, from its path; null for anything else. */
export async function audienceOf(context: RouteContext): Promise<Audience | null> {
  const { audience } = await context.params
  return audience && isAudience(audience) ? audience : null
}

/**
 * Wraps a handler that needs a session of the route's audience. Starts from a refusal: no
 * bearer token answers 401 before any database is reached; an unknown, ended or other-audience
 * session answers 401 too. The handler receives the rights read for this request.
 */
export function withSession(
  handler: (request: Request, rights: Rights, context: RouteContext) => Promise<Response>,
) {
  return async (request: Request, context: RouteContext): Promise<Response> => {
    const token = bearer(request)
    if (!token) return unauthenticated()
    const audience = await audienceOf(context)
    if (!audience) return unauthenticated()
    const db = database()
    const session = await authenticate(db, authConfig(), { token, audience })
    if (!session) return unauthenticated()
    const rights = await loadRights(db, session)
    // The browser's visitor and run (guided journeys ADR): the marks of what the request writes.
    return withoutMarks(
      await visiting(db, request, () => handler(request, rights, context), session.userId),
    )
  }
}

/** Reads a JSON body; null when it is not JSON. */
export async function body(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

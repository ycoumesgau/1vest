import { cmsPayload } from '../../../cms/glossary/read'
import { decideConsent } from '../../../mcp/authorize-flow'
import { closedResponse, mcpOAuthConfig, NO_STORE, readCapped } from '../../../mcp/runtime'

export const dynamic = 'force-dynamic'

/** The consent form sends a ticket and a word. */
const MAX_BODY_BYTES = 8 * 1024

/**
 * Authorization endpoint of the CMS connector (`2026-12-06-cms-connector.md`).
 *
 * `GET`: Claude sends the browser here. It goes on, request intact, to the consent screen of the
 * admin, which requires the builder's session, validates the request and shows it. Nothing is
 * decided here.
 *
 * `POST`: the Allow or Deny of that screen, with the builder's session.
 */
export async function GET(request: Request): Promise<Response> {
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return closedResponse()
  const { search } = new URL(request.url)
  // A relative location: the host is never read from the request.
  return new Response(null, {
    status: 302,
    headers: { Location: `/admin/oauth/consent${search}`, ...NO_STORE },
  })
}

export async function POST(request: Request): Promise<Response> {
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return closedResponse()

  // Defence in depth: the ticket already binds the decision to the account that saw it.
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== loaded.config.issuer) {
    return Response.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE })
  }

  const raw = await readCapped(request, MAX_BODY_BYTES)
  if (raw === null) {
    return Response.json({ error: 'invalid_request' }, { status: 413, headers: NO_STORE })
  }
  const body = (() => {
    try {
      return JSON.parse(raw) as { ticket?: unknown; decision?: unknown } | null
    } catch {
      return null
    }
  })()

  const payload = await cmsPayload()
  const { user } = await payload.auth({ headers: request.headers })
  const outcome = await decideConsent(
    payload,
    loaded.config,
    { user: user ?? null, ticket: body?.ticket, decision: body?.decision },
    new Date(),
  )
  return Response.json(outcome.body, { status: outcome.status, headers: NO_STORE })
}

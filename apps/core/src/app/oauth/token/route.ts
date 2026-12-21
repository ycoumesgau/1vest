import { cmsPayload } from '../../../cms/glossary/read'
import { closedResponse, mcpOAuthConfig, NO_STORE, readCapped } from '../../../mcp/runtime'
import { exchangeToken } from '../../../mcp/token-flow'

export const dynamic = 'force-dynamic'

/** Token endpoint of the CMS connector: called by Claude's servers, without a session. */
const MAX_BODY_BYTES = 8 * 1024

export async function POST(request: Request): Promise<Response> {
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return closedResponse()

  const contentType = request.headers.get('Content-Type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
    return Response.json({ error: 'invalid_request' }, { status: 400, headers: NO_STORE })
  }
  const raw = await readCapped(request, MAX_BODY_BYTES)
  if (raw === null) {
    return Response.json({ error: 'invalid_request' }, { status: 400, headers: NO_STORE })
  }

  const payload = await cmsPayload()
  const outcome = await exchangeToken(payload, loaded.config, new URLSearchParams(raw), new Date())
  return Response.json(outcome.body, { status: outcome.status, headers: NO_STORE })
}

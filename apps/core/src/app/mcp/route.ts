import { cmsPayload } from '../../cms/glossary/read'
import { authenticateMcpRequest, challengeResponse } from '../../mcp/resource-auth'
import { closedResponse, mcpOAuthConfig, NO_STORE, readCapped } from '../../mcp/runtime'
import { handleMcpRequest } from '../../mcp/server'

export const dynamic = 'force-dynamic'

/** An MCP call is a small JSON body: a longer one is refused before it is read. */
const MAX_BODY_BYTES = 64 * 1024

/**
 * The CMS connector (`2026-12-06-cms-connector.md`): 503 while it is switched off, the RFC 9728
 * challenge without a valid token (which starts OAuth in Claude), then the MCP server of
 * `mcp/server.ts` as the builder who connected the client.
 */
export async function POST(request: Request): Promise<Response> {
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return closedResponse()
  const payload = await cmsPayload()
  const auth = await authenticateMcpRequest(payload, loaded.config, request.headers, new Date())
  if (!auth.ok) return challengeResponse(loaded.config, auth.error)
  const body = await readCapped(request, MAX_BODY_BYTES)
  if (body === null) {
    return Response.json({ error: 'too_large' }, { status: 413, headers: NO_STORE })
  }
  const replay = new Request(request.url, { method: 'POST', headers: request.headers, body })
  return handleMcpRequest(payload, auth.caller, replay)
}

/** Streamable HTTP without a stream from the server: only `POST`. */
export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } })
}

export function DELETE(): Response {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } })
}

import { authorizationServerMetadata } from '../../../mcp/oauth/metadata'
import { closedResponse, mcpOAuthConfig } from '../../../mcp/runtime'

export const dynamic = 'force-dynamic'

/** RFC 8414 discovery document of the CMS connector's authorization server. */
export async function GET(): Promise<Response> {
  const loaded = await mcpOAuthConfig()
  if (!loaded.ok) return closedResponse()
  return Response.json(authorizationServerMetadata(loaded.config), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  })
}

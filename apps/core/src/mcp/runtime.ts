import { loadMcpOAuthConfig, type McpOAuthConfigResult } from './oauth/config'

/**
 * The MCP configuration of this process, read once. Closed on any absence
 * (`oauth/config.ts`): the routes answer 503 without saying which
 * variable is missing; the server's log names the reason.
 */
let cached: Promise<McpOAuthConfigResult> | null = null

export const mcpOAuthConfig = (): Promise<McpOAuthConfigResult> => {
  cached ??= loadMcpOAuthConfig(process.env)
    // A throw while reading the key closes the connector; it never breaks every route.
    .catch((): McpOAuthConfigResult => ({ ok: false, reason: 'bad-key' }))
    .then((result) => {
      // The reason alone, never a value: what the owner needs to read in the logs.
      if (!result.ok && result.reason !== 'disabled') {
        console.warn(`[mcp] connector closed: ${result.reason}`)
      }
      return result
    })
  return cached
}

/** Tests load another environment. */
export const resetMcpOAuthConfig = (): void => {
  cached = null
}

export const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' } as const

export const closedResponse = (): Response =>
  Response.json({ error: 'mcp_closed' }, { status: 503, headers: NO_STORE })

/**
 * A request body read up to `maxBytes`, counted in bytes as they arrive: `null` past it, whether
 * the size was announced or not (a chunked body has no `Content-Length`). The connector's bodies
 * are small; the platform's own limit is far larger.
 */
export const readCapped = async (request: Request, maxBytes: number): Promise<string | null> => {
  const announced = request.headers.get('Content-Length')
  if (announced !== null && !(Number(announced) <= maxBytes)) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

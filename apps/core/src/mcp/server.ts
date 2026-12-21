import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { CallToolRequestSchema, ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js'
import type { Payload } from 'payload'
import { z } from 'zod'
import type { McpCaller } from './resource-auth'
import { type McpBuilder, recordMcpEvent } from './store'
import { TOOLS, type ToolDefinition, ToolRefusal } from './tools'

/**
 * The CMS connector's MCP server (`2026-12-06-cms-connector.md`), built for one request: the
 * caller is known (`resource-auth.ts` checked its token and read its connection again), and
 * only the closed list of `tools.ts` is registered. Stateless: no session, no stream from the
 * server, each answer a JSON body.
 */

/** A lone half of a UTF-16 pair, which Postgres' jsonb refuses, becomes U+FFFD. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
export const wellFormed = (text: string): string => text.replace(LONE_SURROGATE, '\uFFFD')

/** A journaled input is cut short: a long definition is enough to recognise. */
const MAX_JOURNALED = 2000
export const summarize = (value: unknown): string => {
  const text = JSON.stringify(value ?? null)
  // Cut on a whole character: half of an emoji's pair is refused by Postgres' jsonb.
  return text.length > MAX_JOURNALED ? `${wellFormed(text.slice(0, MAX_JOURNALED))}…` : text
}

/** What a refusal says to the client: its own words for a refusal, a name for anything else. */
const errorText = (error: unknown): string => {
  if (error instanceof ToolRefusal) return error.message
  const name = error instanceof Error ? error.name : 'Error'
  if (name === 'ValidationError' && error instanceof Error) return `Refused: ${error.message}`
  if (name === 'Forbidden') return 'Refused: this connector may not do that.'
  return `The call failed (${name}).`
}

type CallResult = { content: { type: 'text'; text: string }[]; isError?: boolean }

/**
 * Runs one call of a listed tool and writes its journal line whatever happens: refused by its
 * input schema, answered, refused by the tool or the collection, or thrown. The tool's writes
 * and their journal line share one transaction: a write the journal cannot record is undone. A
 * write's line holds what it changed, before and after.
 */
export const runJournaled = async (
  tool: ToolDefinition,
  payload: Payload,
  caller: McpCaller,
  rawInput: unknown,
): Promise<CallResult> => {
  const journal = (
    isError: boolean,
    target: string | null,
    details: Record<string, unknown>,
    req?: { readonly transactionID?: number | string },
  ) =>
    recordMcpEvent(
      payload,
      {
        type: 'tool_call',
        userId: String(caller.user.id),
        authorizationId: caller.authorizationId,
        clientId: caller.clientId,
        tool: tool.name,
        target: target === null ? null : wellFormed(target),
        isError,
        details: { input: summarize(rawInput), ...details },
      },
      req,
    )
  const failed = (text: string): CallResult => ({
    content: [{ type: 'text', text }],
    isError: true,
  })

  const parsed = await z.object(tool.input).safeParseAsync(rawInput ?? {})
  if (!parsed.success) {
    const message = `Refused: invalid arguments. ${z.prettifyError(parsed.error)}`
    await journal(true, null, { error: 'InvalidParams', message: summarize(message) })
    return failed(message)
  }

  const transactionID = (await payload.db.beginTransaction()) ?? undefined
  const req = transactionID === undefined ? undefined : { transactionID }
  try {
    const outcome = await tool.run(
      { payload, builder: caller.user as McpBuilder, req },
      parsed.data,
    )
    await journal(
      false,
      outcome.target,
      tool.readOnly ? {} : { before: summarize(outcome.before), after: summarize(outcome.after) },
      req,
    )
    if (transactionID !== undefined) await payload.db.commitTransaction(transactionID)
    return { content: [{ type: 'text', text: JSON.stringify(outcome.result, null, 2) }] }
  } catch (error) {
    if (transactionID !== undefined) await payload.db.rollbackTransaction(transactionID)
    const name = error instanceof Error ? error.name : 'Error'
    try {
      await journal(true, null, { error: name, message: summarize(errorText(error)) })
    } catch {
      // Nothing was written: the call's transaction is rolled back. No raw error goes back.
      return failed('The call failed, and nothing was changed.')
    }
    return failed(errorText(error))
  }
}

export const buildServer = (payload: Payload, caller: McpCaller): McpServer => {
  const server = new McpServer(
    { name: '1vest-cms', version: '1.0.0' },
    {
      instructions:
        'Edit the editorial content of the 1vest demonstration: the lexicon, the interface texts and the e-mail templates, in French and English; and set the daily caps of the demo. Every change is live at once and journaled. Nothing can be deleted here.',
    },
  )
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: {
          title: tool.title,
          readOnlyHint: tool.readOnly,
          destructiveHint: false,
          idempotentHint: tool.readOnly || tool.name.startsWith('update_'),
          openWorldHint: false,
        },
      },
      // Never called: the handler below answers every call (registration gives `tools/list`).
      () => {
        throw new McpError(ErrorCode.InternalError, 'unreachable')
      },
    )
  }
  // The SDK would refuse an input its schema rejects before any tool runs, out of reach of the
  // journal. This handler takes `tools/call` over, validates the input itself and journals every
  // outcome. A name outside the list is refused here and not journaled: it reaches nothing.
  const byName = new Map(TOOLS.map((tool) => [tool.name, tool]))
  server.server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name)
    if (!tool) {
      throw new McpError(ErrorCode.InvalidParams, `Tool ${request.params.name} not found`)
    }
    return runJournaled(tool, payload, caller, request.params.arguments)
  })
  // The list never changes during a call: a client told otherwise holds a request open for it.
  server.server.registerCapabilities({ tools: { listChanged: false } })
  return server
}

/** Answers one MCP request (Streamable HTTP, stateless, JSON answers). */
export const handleMcpRequest = async (
  payload: Payload,
  caller: McpCaller,
  request: Request,
): Promise<Response> => {
  const server = buildServer(payload, caller)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
}

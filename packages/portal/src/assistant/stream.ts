/**
 * Claire's answers as `core` streams them (lot 4, #144; #436): the AI SDK's UI message stream,
 * read here without the SDK. A portal does not depend on `ai` (only `core` does): the stream is
 * server-sent events whose `data:` lines are JSON chunks of a small closed list, and a message is
 * the list of its parts, as `core` keeps it in the history (`GET …/conversations/{id}`). A chunk
 * this file does not know is ignored, never an error: a newer `core` may send more.
 */

/** A part of a message, as `core` keeps it: a text, or a tool call and its result. */
export type TextPart = { type: 'text'; text: string }
export type ToolPart = {
  /** `tool-<name>`: `tool-get_portfolio`, `tool-render_view`. */
  type: `tool-${string}`
  toolCallId: string
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error'
  input?: unknown
  output?: unknown
  errorText?: string
}
export type Part = TextPart | ToolPart | { type: string; [key: string]: unknown }

export const isText = (part: Part): part is TextPart =>
  part.type === 'text' && typeof (part as TextPart).text === 'string'
export const isTool = (part: Part): part is ToolPart =>
  part.type.startsWith('tool-') && typeof (part as ToolPart).toolCallId === 'string'
export const toolName = (part: ToolPart) => part.type.slice('tool-'.length)

/** A chunk of the stream: its `type`, and the fields of that type. */
export type Chunk = { type: string; [key: string]: unknown }

/** What a stream has built so far: the answer's parts, and how it ended. */
export type Building = {
  parts: Part[]
  /** `core`'s error code (`assistant_failed`), when the stream said one. */
  error: string | null
  finished: boolean
}

export const building = (): Building => ({ parts: [], error: null, finished: false })

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * The answer after one more chunk. Pure: a new object each time, so that a React state holding it
 * changes. Texts are found by their stream id, tool calls by theirs.
 */
export function applyChunk(state: Building, chunk: Chunk, ids: Map<string, number>): Building {
  const parts = [...state.parts]
  const textAt = (id: string) => ids.get(`text:${id}`)
  const toolAt = (id: string) => ids.get(`tool:${id}`)
  switch (chunk.type) {
    case 'text-start': {
      ids.set(`text:${str(chunk.id)}`, parts.length)
      parts.push({ type: 'text', text: '' })
      return { ...state, parts }
    }
    case 'text-delta': {
      let at = textAt(str(chunk.id))
      if (at === undefined) {
        at = parts.length
        ids.set(`text:${str(chunk.id)}`, at)
        parts.push({ type: 'text', text: '' })
      }
      const part = parts[at] as TextPart
      parts[at] = { ...part, text: part.text + str(chunk.delta) }
      return { ...state, parts }
    }
    case 'tool-input-start':
    case 'tool-input-available': {
      const id = str(chunk.toolCallId)
      const known = toolAt(id)
      const part: ToolPart = {
        ...(known !== undefined ? (parts[known] as ToolPart) : {}),
        type: `tool-${str(chunk.toolName)}`,
        toolCallId: id,
        state: chunk.type === 'tool-input-start' ? 'input-streaming' : 'input-available',
        ...(chunk.type === 'tool-input-available' ? { input: chunk.input } : {}),
      }
      if (known === undefined) {
        ids.set(`tool:${id}`, parts.length)
        parts.push(part)
      } else parts[known] = part
      return { ...state, parts }
    }
    case 'tool-output-available':
    case 'tool-output-error': {
      const at = toolAt(str(chunk.toolCallId))
      if (at === undefined) return state
      const part = parts[at] as ToolPart
      parts[at] =
        chunk.type === 'tool-output-available'
          ? { ...part, state: 'output-available', output: chunk.output }
          : { ...part, state: 'output-error', errorText: str(chunk.errorText) }
      return { ...state, parts }
    }
    // A step of the model begins: what the bubble says follows it (`turn.ts`), nothing is drawn.
    case 'start-step':
      return { ...state, parts: [...parts, { type: 'step-start' }] }
    case 'error':
      return { ...state, error: str(chunk.errorText) || 'assistant_failed' }
    case 'finish':
      return { ...state, finished: true }
    // `core` stopped the turn (its own bound): what was written stays, the rest did not come.
    case 'abort':
      return { ...state, finished: true, error: state.error ?? 'assistant_aborted' }
    default:
      return state
  }
}

/**
 * Reads a UI message stream to its end, calling `onChunk` for each JSON chunk. Lines other than
 * `data:` (comments, `event:`) and `[DONE]` are skipped; a line that is not JSON is skipped.
 */
export async function readChunks(
  body: ReadableStream<Uint8Array>,
  onChunk: (chunk: Chunk) => void,
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  const line = (raw: string) => {
    const text = raw.replace(/\r$/, '')
    if (!text.startsWith('data:')) return
    const data = text.slice(5).trimStart()
    if (!data || data === '[DONE]') return
    try {
      const chunk = JSON.parse(data) as unknown
      if (chunk && typeof chunk === 'object' && typeof (chunk as Chunk).type === 'string') {
        onChunk(chunk as Chunk)
      }
    } catch {
      // A broken line says nothing a reader needs.
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    pending += decoder.decode(value, { stream: true })
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const l of lines) line(l)
  }
  pending += decoder.decode()
  if (pending) line(pending)
}

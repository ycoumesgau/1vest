// Claire's answers read from `core`'s UI message stream without the AI SDK (#436).
import { describe, expect, it } from 'vitest'
import { applyChunk, building, type Chunk, readChunks } from './stream'

const encoder = new TextEncoder()
const streamOf = (pieces: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of pieces) controller.enqueue(encoder.encode(p))
      controller.close()
    },
  })

const sse = (chunks: unknown[]) =>
  `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`

const build = (chunks: Chunk[]) => {
  const ids = new Map<string, number>()
  return chunks.reduce((state, chunk) => applyChunk(state, chunk, ids), building())
}

describe('the UI message stream', () => {
  it('reads every data line, also cut across reads, and skips [DONE], comments and broken lines', async () => {
    const text = `: ping\n\n${sse([{ type: 'start' }, { type: 'text-start', id: 'a' }])}data: {broken\n\n`
    const cut = [text.slice(0, 7), text.slice(7, 30), text.slice(30)]
    const seen: string[] = []
    await readChunks(streamOf(cut), (c) => seen.push(c.type))
    expect(seen).toEqual(['start', 'text-start'])
  })

  it('builds the answer’s texts and tool calls as core keeps them, and marks its steps', () => {
    const state = build([
      { type: 'start' },
      { type: 'text-start', id: 'r11' },
      { type: 'text-delta', id: 'r11', delta: 'Je suis ' },
      { type: 'text-delta', id: 'r11', delta: 'Claire.' },
      { type: 'text-end', id: 'r11' },
      { type: 'start-step' },
      { type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_portfolio' },
      { type: 'tool-input-available', toolCallId: 'c1', toolName: 'get_portfolio', input: {} },
      { type: 'tool-output-available', toolCallId: 'c1', output: { holders: [] } },
      {
        type: 'tool-input-available',
        toolCallId: 'c2',
        toolName: 'get_fund',
        input: { fund: 'x' },
      },
      { type: 'tool-output-error', toolCallId: 'c2', errorText: 'tool_failed' },
      { type: 'text-start', id: 't2' },
      { type: 'text-delta', id: 't2', delta: 'Voici.' },
      { type: 'something-new', value: 1 },
      { type: 'finish' },
    ])
    expect(state).toEqual({
      parts: [
        { type: 'text', text: 'Je suis Claire.' },
        { type: 'step-start' },
        {
          type: 'tool-get_portfolio',
          toolCallId: 'c1',
          state: 'output-available',
          input: {},
          output: { holders: [] },
        },
        {
          type: 'tool-get_fund',
          toolCallId: 'c2',
          state: 'output-error',
          input: { fund: 'x' },
          errorText: 'tool_failed',
        },
        { type: 'text', text: 'Voici.' },
      ],
      error: null,
      finished: true,
    })
  })

  it('keeps what was written when the stream says an error', () => {
    const state = build([
      { type: 'text-delta', id: 'x', delta: 'Début' },
      { type: 'error', errorText: 'assistant_failed' },
    ])
    expect(state.parts).toEqual([{ type: 'text', text: 'Début' }])
    expect(state.error).toBe('assistant_failed')
  })

  it('ignores the output of a call it never saw start', () => {
    const state = build([{ type: 'tool-output-available', toolCallId: 'nope', output: 1 }])
    expect(state.parts).toEqual([])
  })
})

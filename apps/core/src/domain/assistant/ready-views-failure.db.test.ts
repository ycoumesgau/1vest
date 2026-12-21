import { simulateReadableStream, type UIMessageChunk } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { openConversation } from './conversations'
import { takeTurn } from './turns'

// The filling of a view fails (a statement timeout, the database gone): `resolveView` throws.
vi.mock('./catalogue', async (importOriginal) => {
  const real = await importOriginal<typeof import('./catalogue')>()
  return {
    ...real,
    resolveView: async () => {
      throw new Error('statement timeout')
    },
  }
})

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}

describe('a ready view whose filling fails', () => {
  it('shows nothing and no error: her answer is whole, and the model may draw a view', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const offered: string[][] = []
    const model = new MockLanguageModelV4({
      doStream: async (options) => {
        offered.push((options.tools ?? []).map((tool) => tool.name))
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: 'Votre portefeuille.' },
              { type: 'text-end', id: 't' },
              { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
            ] as never[],
          }),
        }
      },
      doGenerate: async () => ({
        content: [
          {
            type: 'tool-call',
            toolCallId: 'p',
            toolName: 'pick_view',
            input: JSON.stringify({ view: 'portfolio_allocation' }),
          },
        ],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage,
        warnings: [],
      }),
    })
    const stream = value(
      await takeTurn(
        kit.db,
        rights,
        { conversationId: c.id, text: 'Répartition ?', channel: 'chat', locale: 'fr' },
        { model, lexicon: async () => [] },
      ),
    )
    const chunks: UIMessageChunk[] = []
    const reader = stream.getReader()
    for (;;) {
      const { done, value: chunk } = await reader.read()
      if (done) break
      chunks.push(chunk as UIMessageChunk)
    }
    expect(chunks.some((x) => x.type === 'error')).toBe(false)
    expect(chunks.at(-1)?.type).toBe('finish')
    expect([...(offered[1] ?? [])].sort()).toEqual(['render_view', 'suggest_follow_ups'])
  })
})

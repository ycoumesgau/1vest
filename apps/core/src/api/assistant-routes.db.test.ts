import path from 'node:path'
import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { r11 } from '../domain/assistant/prompt'
import * as t from '../domain/db/schema'
import { useChatModel } from './assistant'
import { openRoutes, type RouteKit } from './route-kit'

let kit: RouteKit
beforeAll(async () => {
  kit = await openRoutes()
}, 120_000)
afterAll(async () => {
  useChatModel(undefined)
  await kit?.close()
})

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
const answering = (text: string) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: text },
          { type: 'text-end', id: 't' },
          { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
        ] as never[],
      }),
    }),
  })

/** The turn's route, read as the portal reads it: server-sent events, not JSON. */
async function turn(token: string, id: string, body: unknown) {
  const module = (await import(
    /* @vite-ignore */ path.join(
      import.meta.dirname,
      '../app/v1/[audience]/assistant/conversations/[id]/turns/route.ts',
    )
  )) as { POST: (r: Request, c: unknown) => Promise<Response> }
  const response = await module.POST(
    new Request(`http://core.test/v1/investor/assistant/conversations/${id}/turns`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ audience: 'investor', id }) },
  )
  return {
    status: response.status,
    type: response.headers.get('content-type'),
    text: await response.text(),
  }
}

describe('Claire’s routes', () => {
  it('opens a conversation, streams a turn, keeps it, and deletes it', async () => {
    const token = await kit.signIn('client1', 'investor')
    const opened = await kit.call(
      'POST',
      '[audience]/assistant/conversations',
      { audience: 'investor' },
      { token, body: { context: { screen: 'INV-90' } } },
    )
    expect(opened.status).toBe(201)
    const id = opened.body.id as string

    useChatModel(answering('Bonjour Camille.'))
    const answered = await turn(token, id, { text: 'Bonjour', locale: 'fr' })
    expect(answered.status).toBe(200)
    expect(answered.type?.startsWith('text/event-stream')).toBe(true)
    expect(answered.text).toContain(JSON.stringify(r11('fr')).slice(1, -1))
    expect(answered.text).toContain('Bonjour Camille.')

    const read = await kit.call(
      'GET',
      '[audience]/assistant/conversations/[id]',
      { audience: 'investor', id },
      { token },
    )
    expect(read.status).toBe(200)
    expect((read.body.messages as unknown[]).length).toBe(2)

    const listed = await kit.call(
      'GET',
      '[audience]/assistant/conversations',
      { audience: 'investor' },
      { token },
    )
    expect((listed.body as unknown as { id: string }[]).some((c) => c.id === id)).toBe(true)

    const gone = await kit.call(
      'DELETE',
      '[audience]/assistant/conversations/[id]',
      { audience: 'investor', id },
      { token },
    )
    expect(gone.status).toBe(200)
  })

  it('pins a view of an answer once: 201, then 200 with the same pin (#491)', async () => {
    const token = await kit.signIn('client1', 'investor')
    const opened = await kit.call(
      'POST',
      '[audience]/assistant/conversations',
      { audience: 'investor' },
      { token, body: {} },
    )
    const conversationId = opened.body.id as string
    const spec = {
      title: 'Votre portefeuille',
      components: [
        {
          type: 'bar_chart',
          source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' },
        },
      ],
    }
    await kit.db.insert(t.aiMessage).values({
      conversationId,
      role: 'assistant',
      parts: [
        { type: 'tool-render_view', toolCallId: 'v1', state: 'output-available', input: spec },
      ],
    })
    const pin = () =>
      kit.call(
        'POST',
        '[audience]/assistant/pins',
        { audience: 'investor' },
        { token, body: { conversationId, toolCallId: 'v1', locale: 'fr' } },
      )
    const first = await pin()
    expect(first.status).toBe(201)
    const again = await pin()
    expect(again.status).toBe(200)
    expect(again.body.id).toBe(first.body.id)
    expect(['created' in first.body, 'created' in again.body]).toEqual([false, false])
    // The list's titles alone, and the home's count (#510).
    const titles = await kit.call(
      'GET',
      '[audience]/assistant/pins',
      { audience: 'investor' },
      { token, query: { fill: 'false', locale: 'fr' } },
    )
    const items = titles.body.items as { id: string; view?: unknown }[]
    expect(titles.body.max).toBe(12)
    expect(items.some((p) => p.id === first.body.id && !('view' in p))).toBe(true)
    // A full home: the refusal says the count.
    const [row] = await kit.db
      .select()
      .from(t.pinnedView)
      .where(eq(t.pinnedView.id, first.body.id as string))
    if (!row) throw new Error('no pin')
    const { id: _id, ...copy } = row
    await kit.db
      .insert(t.pinnedView)
      .values(Array.from({ length: 11 }, (_, i) => ({ ...copy, toolCallId: `filler-${i}` })))
    await kit.db.insert(t.aiMessage).values({
      conversationId,
      role: 'assistant',
      parts: [
        { type: 'tool-render_view', toolCallId: 'v2', state: 'output-available', input: spec },
      ],
    })
    const full = await kit.call(
      'POST',
      '[audience]/assistant/pins',
      { audience: 'investor' },
      { token, body: { conversationId, toolCallId: 'v2', locale: 'fr' } },
    )
    expect([full.status, full.body.status, full.body.max]).toEqual([409, 'max_pins', 12])
  })

  it('refuses without a session, without a model, and another user’s conversation', async () => {
    const token = await kit.signIn('client1', 'investor')
    const opened = await kit.call(
      'POST',
      '[audience]/assistant/conversations',
      { audience: 'investor' },
      { token, body: {} },
    )
    const id = opened.body.id as string
    expect((await turn('x'.repeat(30), id, { text: 'Bonjour' })).status).toBe(401)
    useChatModel(null)
    expect((await turn(token, id, { text: 'Bonjour' })).status).toBe(503)
    useChatModel(answering('non'))
    const other = await kit.signIn('lp3-contact', 'investor')
    expect((await turn(other, id, { text: 'Bonjour' })).status).toBe(404)
    const bad = await kit.call(
      'POST',
      '[audience]/assistant/conversations',
      { audience: 'investor' },
      { token, body: { context: { nested: { deep: true } } } },
    )
    expect(bad.status).toBe(400)
  })
})

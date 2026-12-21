import { simulateReadableStream, type UIMessageChunk } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { resolveView } from './catalogue'
import { openConversation, readConversation } from './conversations'
import { pinView } from './pins'
import { READY_ID, READY_VIEWS, readySpec } from './ready-views'
import type { ToolContext } from './tools'
import { takeTurn } from './turns'
import { isOther } from './view'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const lexicon = async () => []

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}

const say = (text: string) => [
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: text },
  { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
]

const call = (toolName: string, input: unknown) => [
  { type: 'tool-call', toolCallId: `c-${toolName}`, toolName, input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage },
]

/** A model whose streamed steps follow the script, and whose pick of a ready view is `picked`. */
function scripted(steps: Record<string, unknown>[][], picked: string | Error | 'hang') {
  let i = 0
  const prompts: unknown[] = []
  const offered: string[][] = []
  const picks: unknown[] = []
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      prompts.push(options.prompt)
      offered.push((options.tools ?? []).map((tool) => tool.name))
      const chunks = steps[Math.min(i, steps.length - 1)] ?? []
      i += 1
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) }
    },
    doGenerate: async (options) => {
      picks.push(options.prompt)
      if (picked instanceof Error) throw picked
      if (picked === 'hang') {
        // A saturated provider: no answer until the call is cancelled.
        await new Promise((_, reject) =>
          options.abortSignal?.addEventListener('abort', () => reject(new Error('aborted'))),
        )
      }
      return {
        content: [
          {
            type: 'tool-call',
            toolCallId: 'p1',
            toolName: 'pick_view',
            input: JSON.stringify({ view: picked }),
          },
        ],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
  return { model, prompts, offered, picks }
}

async function drain(stream: ReadableStream): Promise<UIMessageChunk[]> {
  const out: UIMessageChunk[] = []
  const reader = stream.getReader()
  for (;;) {
    const { done, value: chunk } = await reader.read()
    if (done) return out
    out.push(chunk as UIMessageChunk)
  }
}

const viewsOf = (chunks: UIMessageChunk[]) =>
  chunks.filter(
    (c): c is Extract<UIMessageChunk, { type: 'tool-input-available' }> =>
      c.type === 'tool-input-available' && c.toolName === 'render_view',
  )

describe('the ready views (#144, 8 December 2026)', () => {
  it('fills each one from the seed, under the rights of the audience it is offered to', async () => {
    const people = { investor: PEOPLE.client, partner: PEOPLE.adviser } as const
    for (const view of READY_VIEWS) {
      for (const audience of view.audiences) {
        const ctx = {
          db: kit.db,
          rights: await kit.rights(people[audience as keyof typeof people], audience),
          locale: 'fr',
          lexicon,
        } satisfies ToolContext
        const resolved = await resolveView(ctx, readySpec(view.id, 'fr'))
        expect({ id: view.id, refused: 'error' in resolved }).toEqual({
          id: view.id,
          refused: false,
        })
        if (!('error' in resolved)) {
          expect(resolved.components.length).toBe(view.components.length)
        }
      }
    }
  })

  it('ranks the look-through largest first, a company held through several funds on one line', async () => {
    const ctx = {
      db: kit.db,
      rights: await kit.rights(PEOPLE.client, 'investor'),
      locale: 'fr',
      lexicon,
    } satisfies ToolContext
    const view = await resolveView(ctx, readySpec('look_through', 'fr'))
    if ('error' in view) throw new Error('refused')
    for (const c of view.components) {
      if (c.data.kind !== 'series') continue
      const values = c.data.items.map((i) => i.value)
      // Largest first, a report's own « Autres » after every other line.
      const others = c.data.items.filter((i) => isOther(i.label)).map((i) => i.value)
      const named = c.data.items.filter((i) => !isOther(i.label)).map((i) => i.value)
      expect(values).toEqual([...named.sort((a, b) => b - a), ...others.sort((a, b) => b - a)])
      expect(values.includes(0)).toBe(false)
      const labels = c.data.items.map((i) => i.label)
      expect(new Set(labels).size).toBe(labels.length)
      // One name per thing, estimates to the euro (D1 suite v25).
      const odd = labels.filter((l) => ['USA', 'Etats-Unis', 'Soins de santé'].includes(l))
      expect(odd).toEqual([])
      expect(values.every((v) => Number.isInteger(v))).toBe(true)
    }
  })

  it('shows the view picked when her words end, then asks only the questions to ask next', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, prompts, offered, picks } = scripted(
      [
        say('Votre portefeuille vaut 125 000 €.'),
        call('suggest_follow_ups', { questions: ['Et par transparence ?'] }),
      ],
      'portfolio_allocation',
    )
    const outcome = await takeTurn(
      kit.db,
      rights,
      {
        conversationId: c.id,
        text: 'Quelle est la répartition de mon portefeuille ?',
        channel: 'chat',
        locale: 'fr',
      },
      { model, lexicon },
    )
    const chunks = await drain(value(outcome))
    expect(picks.length).toBe(1)
    // The pick reads the person's words, never a tool's result.
    expect(JSON.stringify(picks[0]).includes('répartition de mon portefeuille')).toBe(true)
    const views = viewsOf(chunks)
    expect(views.length).toBe(1)
    const shown = views[0]
    expect(shown?.toolCallId.startsWith(READY_ID)).toBe(true)
    expect((shown?.input as { title?: string } | undefined)?.title).toBe(
      'Répartition de votre portefeuille',
    )
    // After her words, before the questions to ask next.
    const at = (type: string) => chunks.findIndex((x) => x.type === type)
    const viewAt = chunks.indexOf(shown as UIMessageChunk)
    expect(at('text-delta') < viewAt).toBe(true)
    const filled = chunks.find(
      (x) => x.type === 'tool-output-available' && x.toolCallId === shown?.toolCallId,
    ) as { output: { components: unknown[] } } | undefined
    expect(filled?.output.components.length).toBe(3)
    // The second part offers no view: one is shown.
    expect(prompts.length).toBe(2)
    expect(offered[1]).toEqual(['suggest_follow_ups'])
    expect(JSON.stringify(prompts[1]).includes('with a view under it')).toBe(true)

    // Kept in the answer, pinned as any view.
    const read = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { parts: { type: string; toolCallId?: string }[] }[]
    }
    const kept = read.messages.at(-1)?.parts.find((p) => p.type === 'tool-render_view')
    expect(kept?.toolCallId).toBe(shown?.toolCallId)
    const ctx = { db: kit.db, rights, locale: 'fr', lexicon } satisfies ToolContext
    const pin = value(await pinView(ctx, { conversationId: c.id, toolCallId: shown?.toolCallId }))
    expect(pin.title).toBe('Répartition de votre portefeuille')

    // The next turn's model is not sent it: its call is none of a provider's.
    const next = scripted([say('D’accord.')], 'none')
    await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Merci', channel: 'chat', locale: 'fr' },
          { model: next.model, lexicon },
        ),
      ),
    )
    expect(JSON.stringify(next.prompts[0]).includes(READY_ID)).toBe(false)
    expect(JSON.stringify(next.prompts[0]).includes('125 000')).toBe(true)
  })

  it('ends a video turn with her words when a ready view is shown', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const { model, prompts } = scripted(
      [say('Voici votre portefeuille par transparence.'), say('Pas ceci.')],
      'look_through',
    )
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          {
            conversationId: c.id,
            text: 'Montre-moi la vue par transparence',
            channel: 'video',
            locale: 'fr',
          },
          { model, lexicon },
        ),
      ),
    )
    expect(prompts.length).toBe(1)
    expect((viewsOf(chunks)[0]?.input as { title?: string } | undefined)?.title).toBe(
      'Votre portefeuille par transparence',
    )
  })

  it('leaves the view to the model when none is picked or the pick fails', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    for (const picked of ['none', new Error('saturated')]) {
      const c = value(await openConversation(kit.db, rights, {}))
      const { model, prompts, offered } = scripted(
        [say('La part A vaut 1,23 €.'), call('suggest_follow_ups', { questions: ['Et ?'] })],
        picked,
      )
      const chunks = await drain(
        value(
          await takeTurn(
            kit.db,
            rights,
            {
              conversationId: c.id,
              text: 'Quelle est la valeur de la part A ?',
              channel: 'chat',
              locale: 'fr',
            },
            { model, lexicon },
          ),
        ),
      )
      expect(viewsOf(chunks).length).toBe(0)
      expect(prompts.length).toBe(2)
      expect([...(offered[1] ?? [])].sort()).toEqual(['render_view', 'suggest_follow_ups'])
    }
  })

  it('leaves the view to the model when the pick is late', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, prompts, offered } = scripted(
      [
        say('Votre portefeuille vaut 125 000 €.'),
        call('suggest_follow_ups', { questions: ['Et ?'] }),
      ],
      'hang',
    )
    const started = Date.now()
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          {
            conversationId: c.id,
            text: 'Répartition de mon portefeuille ?',
            channel: 'chat',
            locale: 'fr',
          },
          { model, lexicon },
        ),
      ),
    )
    expect(viewsOf(chunks).length).toBe(0)
    expect([...(offered[1] ?? [])].sort()).toEqual(['render_view', 'suggest_follow_ups'])
    expect(prompts.length).toBe(2)
    // Waited for the pick a short while only after her words.
    expect(Date.now() - started < 10_000).toBe(true)
  })

  it('shows nothing of a ready view her rights do not fill, and leaves the view to the model', async () => {
    // A person with no holder in the investor's space: the portfolio is out of reach.
    const rights = await kit.rights(PEOPLE.middle, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, offered } = scripted(
      [
        say('Je ne trouve pas de portefeuille.'),
        call('suggest_follow_ups', { questions: ['Et ?'] }),
      ],
      'portfolio_allocation',
    )
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          {
            conversationId: c.id,
            text: 'Répartition de mon portefeuille ?',
            channel: 'chat',
            locale: 'fr',
          },
          { model, lexicon },
        ),
      ),
    )
    expect(viewsOf(chunks).length).toBe(0)
    expect(JSON.stringify(chunks).includes('view_refused')).toBe(false)
    expect([...(offered[1] ?? [])].sort()).toEqual(['render_view', 'suggest_follow_ups'])
  })

  it('shows no ready view under an answer with no words', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model } = scripted(
      [[{ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage }]],
      'portfolio_allocation',
    )
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Répartition ?', channel: 'chat', locale: 'fr' },
          { model, lexicon },
        ),
      ),
    )
    expect(viewsOf(chunks).length).toBe(0)
  })

  it('asks no pick in the back office, which has no ready view', async () => {
    const rights = await kit.rights(PEOPLE.middle, 'backoffice')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, picks } = scripted([say('Bonjour.'), say('')], 'portfolio_allocation')
    await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model, lexicon },
        ),
      ),
    )
    expect(picks.length).toBe(0)
  })
})

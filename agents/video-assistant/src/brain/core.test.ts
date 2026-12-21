import { describe, expect, it, vi } from 'vitest'
import { say } from '../texts.js'
import { PAUSE, type Step } from './brain.js'
import {
  BUSY_MS,
  type CoreTiming,
  coreBrain,
  RETRY_MS,
  TURN_TIMEOUT_MS,
  type TurnKept,
  ticketOf,
  type WarmTiming,
  WORKER_SECRET_HEADER,
} from './core.js'

const ticket = {
  conversationId: '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0',
  turnToken: `vt1.eyJ1IjoxfQ.${'a'.repeat(43)}`,
}
const secret = 's'.repeat(32)

/** A server-sent event stream of these chunks, cut in odd places as a network cuts it. */
function sse(chunks: object[], cut = 7): ReadableStream<Uint8Array> {
  const text = `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`
  const bytes = new TextEncoder().encode(text)
  return new ReadableStream({
    start(controller) {
      for (let at = 0; at < bytes.length; at += cut) controller.enqueue(bytes.slice(at, at + cut))
      controller.close()
    },
  })
}

async function all(brain: ReturnType<typeof coreBrain>, text = 'Où en est ma souscription ?') {
  const said: (string | typeof PAUSE | Step)[] = []
  for await (const part of brain.reply({ locale: 'fr', text, history: [] })) said.push(part)
  return said
}

describe('the ticket of a job', () => {
  it('reads core’s dispatch metadata', () => {
    expect(ticketOf(JSON.stringify(ticket))).toEqual(ticket)
  })

  it('is null without it, or when a field is not core’s form', () => {
    expect(ticketOf(undefined)).toBeNull()
    expect(ticketOf('')).toBeNull()
    expect(ticketOf('{')).toBeNull()
    expect(ticketOf(JSON.stringify({ ...ticket, conversationId: 'x' }))).toBeNull()
    expect(ticketOf(JSON.stringify({ ...ticket, turnToken: 'abc' }))).toBeNull()
  })
})

describe('core’s brain', () => {
  it('asks core for the turn on the video channel, with the token and the worker’s secret', async () => {
    const fetch = vi.fn(async () => new Response(sse([{ type: 'finish' }])))
    await all(
      coreBrain({ coreUrl: 'https://api.example.test/', ticket, workerSecret: secret, fetch }),
    )
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(
      `https://api.example.test/v1/investor/assistant/conversations/${ticket.conversationId}/spoken-turns`,
    )
    const headers = init.headers as Record<string, string>
    expect(headers.authorization).toBe(`Bearer ${ticket.turnToken}`)
    expect(headers[WORKER_SECRET_HEADER]).toBe(secret)
    expect(init.redirect).toBe('error')
    expect(JSON.parse(String(init.body))).toEqual({
      text: 'Où en est ma souscription ?',
      channel: 'video',
      locale: 'fr',
    })
  })

  it('speaks the text as it streams, and tells the views drawn once core holds the turn', async () => {
    const kept: TurnKept[] = []
    const fetch = vi.fn(
      async () =>
        new Response(
          sse([
            { type: 'start' },
            { type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_subscriptions' },
            { type: 'tool-output-available', toolCallId: 'c1', output: {} },
            { type: 'tool-input-available', toolCallId: 'c2', toolName: 'render_view', input: {} },
            { type: 'tool-output-available', toolCallId: 'c2', output: { view: 1 } },
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: 'Votre souscription ' },
            { type: 'text-delta', id: 't', delta: 'attend votre signature.' },
            { type: 'text-end', id: 't' },
            { type: 'finish' },
          ]),
        ),
    )
    const said = await all(
      coreBrain({
        coreUrl: 'https://api.example.test',
        ticket,
        workerSecret: secret,
        fetch,
        onKept: (k) => kept.push(k),
      }),
    )
    // Before her first word, each tool's step line, as the chat shows it (#870).
    expect(said).toEqual([
      { step: 'Je cherche l’information. ' },
      { step: 'Je prépare une vue. ' },
      'Votre souscription ',
      'attend votre signature.',
    ])
    expect(kept).toEqual([{ type: 'kept', views: ['c2'] }])
  })

  it('says the apostrophes the model dropped, even cut between two pieces, before a pause', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          sse([
            { type: 'text-delta', id: 't1', delta: 'C est rangé d' },
            { type: 'text-delta', id: 't1', delta: ' abord par fonds. Voyons l' },
            { type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_look_through' },
            { type: 'text-delta', id: 't2', delta: 'L exposition est estimée.' },
            { type: 'finish' },
          ]),
        ),
    )
    const said = await all(
      coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch }),
    )
    expect(said).toEqual([
      'C’est rangé ',
      'd’abord par fonds. Voyons ',
      'l',
      PAUSE,
      'L’exposition est estimée.',
    ])
  })

  it('says the last word at the end of the answer, though it ends on no punctuation', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          sse([
            { type: 'text-delta', id: 't1', delta: 'Vous êtes surtout exposée à' },
            { type: 'text-delta', id: 't1', delta: ' l’industrie' },
            { type: 'finish' },
          ]),
        ),
    )
    const said = await all(
      coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch }),
    )
    expect(said.join('')).toBe('Vous êtes surtout exposée à l’industrie')
  })

  it('pauses where a tool starts after words, once per run of tools', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          sse([
            { type: 'start' },
            { type: 'text-delta', id: 't1', delta: 'Je regarde. ' },
            { type: 'tool-input-start', toolCallId: 'c1', toolName: 'get_subscriptions' },
            { type: 'tool-input-available', toolCallId: 'c1', toolName: 'get_subscriptions' },
            { type: 'tool-output-available', toolCallId: 'c1', output: {} },
            { type: 'tool-input-start', toolCallId: 'c2', toolName: 'render_view' },
            { type: 'tool-output-available', toolCallId: 'c2', output: { view: 1 } },
            { type: 'text-delta', id: 't2', delta: 'Deux souscriptions.' },
            { type: 'tool-input-start', toolCallId: 'c3', toolName: 'suggest_follow_ups' },
            { type: 'finish' },
          ]),
        ),
    )
    const timings: CoreTiming[] = []
    const said = await all(
      coreBrain({
        coreUrl: 'https://c.test',
        ticket,
        workerSecret: secret,
        fetch,
        onTiming: (t) => {
          if (t.step === 'core') timings.push(t)
        },
      }),
    )
    expect(said).toEqual(['Je regarde. ', PAUSE, 'Deux souscriptions.', PAUSE])
    // Where the turn's time went, in numbers only.
    expect(timings).toHaveLength(1)
    expect(timings[0]).toMatchObject({ step: 'core', tools: 3, ok: true })
    expect(timings[0]?.firstWordMs).toBeGreaterThanOrEqual(timings[0]?.responseMs ?? 0)
    expect(
      Object.values(timings[0] ?? {}).every((v) => typeof v !== 'string' || v === 'core'),
    ).toBe(true)
  })

  it('says a step once per tool, before her first word only, and nothing for what core read ahead', async () => {
    const timings: CoreTiming[] = []
    const fetch = vi.fn(
      async () =>
        new Response(
          sse([
            { type: 'tool-input-start', toolCallId: 'a', toolName: 'get_portfolio' },
            { type: 'tool-input-available', toolCallId: 'a', toolName: 'get_portfolio', input: {} },
            { type: 'tool-input-start', toolCallId: 'b', toolName: 'open_screen' },
            { type: 'text-delta', id: 't', delta: 'Vous détenez trois fonds.' },
            { type: 'tool-input-start', toolCallId: 'c', toolName: 'render_view' },
            { type: 'tool-input-start', toolCallId: 'd', toolName: 'suggest_follow_ups' },
            { type: 'tool-input-available', toolCallId: 'preload-1', toolName: 'list_my_actions' },
            { type: 'tool-output-available', toolCallId: 'preload-1', output: {} },
            { type: 'finish' },
          ]),
        ),
    )
    const said = await all(
      coreBrain({
        coreUrl: 'https://c.test',
        ticket,
        workerSecret: secret,
        fetch,
        onTiming: (t) => {
          if (t.step === 'core') timings.push(t)
        },
      }),
    )
    expect(said).toEqual([
      { step: 'Je consulte votre portefeuille. ' },
      'Vous détenez trois fonds.',
      PAUSE,
    ])
    expect(timings[0]?.tools).toBe(4)
  })

  it('says the day’s cap on core’s 429, and a failure on any other refusal', async () => {
    const capped = vi.fn(async () => new Response('{}', { status: 429 }))
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch: capped }),
      ),
    ).toEqual([say('video_assistant.cap', 'fr')])
    const refused = vi.fn(async () => new Response('{}', { status: 401 }))
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch: refused }),
      ),
    ).toEqual([say('video_assistant.failed', 'fr')])
  })

  it('asks again while another answer is under way (409 `answering`), then answers', async () => {
    const busy = () =>
      new Response(JSON.stringify({ error: 'wrong_status', status: 'answering' }), { status: 409 })
    let calls = 0
    const fetch = vi.fn(async () => {
      calls++
      return calls < 3
        ? busy()
        : new Response(sse([{ type: 'text-delta', id: 't', delta: 'Oui.' }]))
    })
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch, retryMs: 5 }),
      ),
    ).toEqual(['Oui.'])
    expect(fetch).toHaveBeenCalledTimes(3)
    // Still under way past the wait: she says so; another 409 is a failure, asked once.
    const always = vi.fn(async () => busy())
    expect(
      await all(
        coreBrain({
          coreUrl: 'https://c.test',
          ticket,
          workerSecret: secret,
          fetch: always,
          retryMs: 5,
          busyMs: 30,
        }),
      ),
    ).toEqual([say('video_assistant.busy', 'fr')])
    const other = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'wrong_status', status: 'closed' }), { status: 409 }),
    )
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch: other }),
      ),
    ).toEqual([say('video_assistant.failed', 'fr')])
    expect(other).toHaveBeenCalledTimes(1)
    // The wait, and how often she asks meanwhile (ADR 2026-12-08-video-assistant-turns).
    expect(BUSY_MS).toBe(30_000)
    expect(RETRY_MS).toBe(1_000)
  })

  it('gives a turn that waited for another answer that much more time', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout')
    const fetch = vi.fn(
      async () => new Response(sse([{ type: 'text-delta', id: 't', delta: 'Oui.' }])),
    )
    await all(
      coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch, busyMs: 7 }),
    )
    expect(timers.mock.calls.some(([, ms]) => ms === TURN_TIMEOUT_MS + 7)).toBe(true)
    timers.mockRestore()
  })

  it('stops waiting for the other answer when the user moves on, saying nothing', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'wrong_status', status: 'answering' }), {
          status: 409,
        }),
    )
    const moved = new AbortController()
    const said: unknown[] = []
    const brain = coreBrain({
      coreUrl: 'https://c.test',
      ticket,
      workerSecret: secret,
      fetch,
      retryMs: 10_000,
    })
    const reading = (async () => {
      for await (const part of brain.reply({
        locale: 'fr',
        text: 'Et mes frais ?',
        history: [],
        signal: moved.signal,
      }))
        said.push(part)
    })()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    // In the pause between two asks.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const at = performance.now()
    moved.abort()
    await reading
    // At once, not after the 10 s pause; asked no more.
    expect(performance.now() - at).toBeLessThan(1_000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(said).toEqual([])
  })

  it('stops at once, saying nothing more, when the user has moved on', async () => {
    let sent: AbortSignal | undefined
    // core thinks: nothing comes until the request is aborted.
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      sent = init.signal ?? undefined
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: {"type":"start"}\n\n'))
          sent?.addEventListener('abort', () => controller.error(sent?.reason))
        },
      })
      return new Response(body)
    })
    const brain = coreBrain({
      coreUrl: 'https://c.test',
      ticket,
      workerSecret: secret,
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    const moved = new AbortController()
    const said: unknown[] = []
    const reading = (async () => {
      for await (const part of brain.reply({
        locale: 'fr',
        text: 'Et mes frais ?',
        history: [],
        signal: moved.signal,
      }))
        said.push(part)
    })()
    await vi.waitFor(() => expect(sent).toBeDefined())
    moved.abort()
    await reading
    expect(sent?.aborted).toBe(true)
    expect(said).toEqual([])
    // Already moved on: core is not asked.
    for await (const part of brain.reply({
      locale: 'fr',
      text: 'Et mes frais ?',
      history: [],
      signal: moved.signal,
    }))
      said.push(part)
    expect(said).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('says a failure when core is unreachable, or streams an error before any word', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch: down }),
      ),
    ).toEqual([say('video_assistant.failed', 'fr')])
    const broken = vi.fn(
      async () =>
        new Response(sse([{ type: 'start' }, { type: 'error', errorText: 'assistant_failed' }])),
    )
    const timings: CoreTiming[] = []
    expect(
      await all(
        coreBrain({
          coreUrl: 'https://c.test',
          ticket,
          workerSecret: secret,
          fetch: broken,
          onTiming: (t) => {
            if (t.step === 'core') timings.push(t)
          },
        }),
      ),
    ).toEqual([say('video_assistant.failed', 'fr')])
    // The failed turn is logged as such, with no first word.
    expect(timings).toMatchObject([{ step: 'core', ok: false, firstWordMs: -1, tools: 0 }])
  })

  it('asks nothing for empty words', async () => {
    const fetch = vi.fn()
    expect(
      await all(
        coreBrain({ coreUrl: 'https://c.test', ticket, workerSecret: secret, fetch }),
        '  ',
      ),
    ).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stops reading core’s answer when the user cuts in', async () => {
    let signal: AbortSignal | undefined
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined
      return new Response(
        sse([
          { type: 'text-delta', id: 't', delta: 'Un. ' },
          { type: 'text-delta', id: 't', delta: 'Deux.' },
        ]),
      )
    })
    const brain = coreBrain({
      coreUrl: 'https://c.test',
      ticket,
      workerSecret: secret,
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    for await (const part of brain.reply({ locale: 'fr', text: 'Bonjour', history: [] })) {
      expect(part).toBe('Un. ')
      break
    }
    expect(signal?.aborted).toBe(true)
  })
})

describe("core woken as the session opens (the owner's test of 14 December 2026)", () => {
  it("asks the turns' route itself, with the token and the secret, and says how long it took", async () => {
    const asked: { url: string; init: RequestInit }[] = []
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      asked.push({ url: String(url), init: init ?? {} })
      return new Response(null, { status: 204 })
    })
    const timings: WarmTiming[] = []
    await coreBrain({
      coreUrl: 'https://c.test/',
      ticket,
      workerSecret: secret,
      fetch: fetch as unknown as typeof globalThis.fetch,
      onTiming: (t) => {
        if (t.step === 'warm') timings.push(t)
      },
    }).warm?.()
    expect(asked).toHaveLength(1)
    expect(asked[0]?.url).toBe(
      `https://c.test/v1/investor/assistant/conversations/${ticket.conversationId}/spoken-turns`,
    )
    expect(asked[0]?.init.method).toBe('GET')
    expect(asked[0]?.init.body).toBeUndefined()
    expect(asked[0]?.init.redirect).toBe('error')
    // Bounded: a core that never answers is given up, the session never waits on it.
    expect(asked[0]?.init.signal instanceof AbortSignal).toBe(true)
    const headers = asked[0]?.init.headers as Record<string, string>
    expect(headers.authorization).toBe(`Bearer ${ticket.turnToken}`)
    expect(headers[WORKER_SECRET_HEADER]).toBe(secret)
    expect(timings).toHaveLength(1)
    expect(timings[0]).toMatchObject({ step: 'warm', status: 204 })
  })

  it('never fails: core down, the first question starts it as before', async () => {
    const timings: WarmTiming[] = []
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    await expect(
      coreBrain({
        coreUrl: 'https://c.test',
        ticket,
        workerSecret: secret,
        fetch: down as unknown as typeof globalThis.fetch,
        onTiming: (t) => {
          if (t.step === 'warm') timings.push(t)
        },
      }).warm?.(),
    ).resolves.toBeUndefined()
    expect(timings).toEqual([expect.objectContaining({ step: 'warm', status: 0 })])
  })
})

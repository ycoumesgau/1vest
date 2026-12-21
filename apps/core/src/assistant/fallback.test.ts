import { APICallError } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forMistral, withFallback } from './model'

type Part = { type: string; [key: string]: unknown }
type Fake = Parameters<typeof withFallback>[0]

const saturated = () =>
  new APICallError({
    message: 'Resource exhausted',
    url: 'https://aiplatform.eu.rep.googleapis.com',
    requestBodyValues: {},
    statusCode: 429,
  })

function streamOf(parts: Part[]): ReadableStream<Part> {
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part)
      controller.close()
    },
  })
}

/** A language model whose `doStream` answers what the script says, one answer per call. */
function fake(script: (Part[] | Error)[]) {
  const calls: { stream: number; last?: unknown } = { stream: 0 }
  const model = {
    specificationVersion: 'v4',
    provider: 'fake',
    modelId: 'fake',
    supportedUrls: {},
    doGenerate: async () => ({}),
    doStream: async (options: unknown) => {
      calls.last = options
      const step = script[Math.min(calls.stream++, script.length - 1)]
      if (step instanceof Error) throw step
      return { stream: streamOf(step as Part[]) }
    },
  }
  return { model: model as unknown as Fake, calls }
}

async function drain(model: ReturnType<typeof withFallback>, abortSignal?: AbortSignal) {
  const out = await (
    model as unknown as {
      doStream: (o: unknown) => Promise<{ stream: ReadableStream<Part> }>
    }
  ).doStream({ prompt: [], abortSignal })
  const parts: Part[] = []
  const reader = out.stream.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done) return parts.map((p) => p.type)
    parts.push(next.value)
  }
}

const text = [{ type: 'stream-start' }, { type: 'text-delta', delta: 'x' }, { type: 'finish' }]
const rescue = [{ type: 'text-delta', delta: 'secours' }, { type: 'finish' }]

describe('the way out when Gemini is saturated, as a stream', () => {
  afterEach(() => vi.restoreAllMocks())

  it('passes an answer through whole', async () => {
    const gemini = fake([text])
    const mistral = fake([rescue])
    expect(await drain(withFallback(gemini.model, mistral.model as never, [0, 0]))).toEqual([
      'stream-start',
      'text-delta',
      'finish',
    ])
    expect(mistral.calls.stream).toBe(0)
  })

  it('asks Gemini again, then answers with Mistral, on a 429 that refuses the call', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const gemini = fake([saturated()])
    const mistral = fake([rescue])
    expect(await drain(withFallback(gemini.model, mistral.model as never, [0, 0]))).toEqual([
      'text-delta',
      'finish',
    ])
    expect(gemini.calls.stream).toBe(3)
    expect(mistral.calls.stream).toBe(1)
  })

  it('stops asking when Gemini answers the second time', async () => {
    const gemini = fake([saturated(), text])
    const mistral = fake([rescue])
    await drain(withFallback(gemini.model, mistral.model as never, [0, 0]))
    expect(gemini.calls.stream).toBe(2)
    expect(mistral.calls.stream).toBe(0)
  })

  it('takes over a stream whose first part says 429', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const opening = [
      { type: 'stream-start' },
      { type: 'error', error: { code: 429, message: 'Resource exhausted' } },
      { type: 'finish' },
    ]
    const gemini = fake([opening])
    const mistral = fake([rescue])
    expect(await drain(withFallback(gemini.model, mistral.model as never, [0, 0]))).toEqual([
      'text-delta',
      'finish',
    ])
    expect(mistral.calls.stream).toBe(1)
  })

  it('never replays a stream already begun', async () => {
    const begun = [
      { type: 'text-delta', delta: 'Bon' },
      { type: 'error', error: { code: 429 } },
    ]
    const gemini = fake([begun])
    const mistral = fake([rescue])
    expect(await drain(withFallback(gemini.model, mistral.model as never, [0, 0]))).toEqual([
      'text-delta',
      'error',
    ])
    expect(mistral.calls.stream).toBe(0)
  })

  it('does not hide another error', async () => {
    const gemini = fake([
      new APICallError({ message: 'no', url: 'u', requestBodyValues: {}, statusCode: 403 }),
    ])
    const mistral = fake([rescue])
    await expect(
      drain(withFallback(gemini.model, mistral.model as never, [0, 0])),
    ).rejects.toBeDefined()
    expect(mistral.calls.stream).toBe(0)
  })

  it('does not take a cancelled call over', async () => {
    const stop = new AbortController()
    stop.abort()
    const gemini = fake([saturated()])
    const mistral = fake([rescue])
    await expect(
      drain(withFallback(gemini.model, mistral.model as never, [0, 0]), stop.signal),
    ).rejects.toBeDefined()
    expect(mistral.calls.stream).toBe(0)
  })
})

describe('the way out, in the middle of a turn', () => {
  it('gives Mistral nine-character tool-call ids, the same for a call and its result', () => {
    const long = 'call_0123456789abcdefghij'
    const out = forMistral({
      prompt: [
        { role: 'user', content: [{ type: 'text', text: 'Bonjour' }] },
        { role: 'assistant', content: [{ type: 'tool-call', toolCallId: long, toolName: 'x' }] },
        { role: 'tool', content: [{ type: 'tool-result', toolCallId: long, toolName: 'x' }] },
        { role: 'system', content: 'plain' },
      ],
    }).prompt as { content: { toolCallId?: string }[] | string }[]
    const idOf = (i: number) =>
      (out[i]?.content as { toolCallId: string }[] | undefined)?.[0]?.toolCallId
    const call = idOf(1) ?? ''
    const result = idOf(2)
    expect(/^[0-9a-z]{9}$/i.test(call)).toBe(true)
    expect(call).toBe(result)
    expect(call).not.toBe(long)
    expect(out[3]?.content).toBe('plain')
  })
})

describe('what the takeover hands to Mistral', () => {
  it('rewrites the tool-call ids of the turn so far', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const gemini = fake([saturated()])
    const mistral = fake([rescue])
    const model = withFallback(gemini.model, mistral.model as never, [0, 0]) as unknown as {
      doStream: (o: unknown) => Promise<unknown>
    }
    await model.doStream({
      prompt: [
        { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'a-very-long-id-0001' }] },
      ],
    })
    const sent = mistral.calls.last as { prompt: { content: { toolCallId: string }[] }[] }
    expect(sent.prompt[0]?.content[0]?.toolCallId).toMatch(/^[0-9a-z]{9}$/i)
  })
})

describe('the pauses and the stream it hands on', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('asks again after 2 s, then 4 s, then hands over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const gemini = fake([saturated()])
    const mistral = fake([rescue])
    const pending = drain(withFallback(gemini.model, mistral.model as never))
    await vi.advanceTimersByTimeAsync(1999)
    expect(gemini.calls.stream).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(gemini.calls.stream).toBe(2)
    await vi.advanceTimersByTimeAsync(3999)
    expect(gemini.calls.stream).toBe(2)
    expect(mistral.calls.stream).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(gemini.calls.stream).toBe(3)
    await pending
    expect(mistral.calls.stream).toBe(1)
  })

  it('stops the call when the turn is cancelled during a pause', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const stop = new AbortController()
    const gemini = fake([saturated()])
    const mistral = fake([rescue])
    const pending = drain(withFallback(gemini.model, mistral.model as never), stop.signal)
    const outcome = pending.then(
      () => 'done',
      () => 'rejected',
    )
    await vi.advanceTimersByTimeAsync(500)
    stop.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(await outcome).toBe('rejected')
    expect(mistral.calls.stream).toBe(0)
  })

  it('cancels Gemini when the reader of the handed-on stream leaves', async () => {
    const cancelled = vi.fn()
    const source = new ReadableStream<Part>({
      start(controller) {
        controller.enqueue({ type: 'text-delta', delta: 'x' })
      },
      cancel: cancelled,
    })
    const model = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doStream: async () => ({ stream: source }),
    } as unknown as Fake
    const wrapped = withFallback(model, fake([rescue]).model as never, [0, 0]) as unknown as {
      doStream: (o: unknown) => Promise<{ stream: ReadableStream<Part> }>
    }
    const { stream } = await wrapped.doStream({ prompt: [] })
    await stream.cancel('gone')
    expect(cancelled).toHaveBeenCalledWith('gone')
  })

  it('cancels a Gemini stream whose first part said 429 before taking over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cancelled = vi.fn()
    const source = new ReadableStream<Part>({
      start(controller) {
        controller.enqueue({
          type: 'error',
          error: { statusCode: 429, code: 429, isRetryable: true, data: {} },
        })
      },
      cancel: cancelled,
    })
    const model = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doStream: async () => ({ stream: source }),
    } as unknown as Fake
    await drain(withFallback(model, fake([rescue]).model as never, []))
    expect(cancelled).toHaveBeenCalled()
  })
})

describe('a Gemini that holds the call', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** A Gemini whose stream says nothing, until its call's signal ends it. */
  function silent() {
    const calls = { stream: 0, cancelled: 0 }
    const model = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doStream: async () => {
        calls.stream++
        return {
          stream: new ReadableStream<Part>({
            start(controller) {
              controller.enqueue({ type: 'stream-start' })
            },
            cancel: () => {
              calls.cancelled++
            },
          }),
        }
      },
    } as unknown as Fake
    return { model, calls }
  }

  it('hands a call silent past its bound to Mistral at once, without asking again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const gemini = silent()
    const mistral = fake([rescue])
    const pending = drain(
      withFallback(gemini.model, mistral.model as never, { firstPartMs: 12_000 }),
    )
    await vi.advanceTimersByTimeAsync(11_999)
    expect(mistral.calls.stream).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual(['text-delta', 'finish'])
    expect(gemini.calls.stream).toBe(1)
    expect(gemini.calls.cancelled).toBe(1)
    expect(mistral.calls.stream).toBe(1)
  })

  it('rests Gemini after a silent call: the next step goes to Mistral without waiting', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const gemini = silent()
    const mistral = fake([rescue])
    const model = withFallback(gemini.model, mistral.model as never, { firstPartMs: 12_000 })
    const first = drain(model)
    await vi.advanceTimersByTimeAsync(12_000)
    await first
    expect(await drain(model)).toEqual(['text-delta', 'finish'])
    expect(gemini.calls.stream).toBe(1)
    expect(mistral.calls.stream).toBe(2)
  })

  it('ends at once when the turn is cancelled while Gemini is silent, with no takeover', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const stop = new AbortController()
    const gemini = silent()
    const mistral = fake([rescue])
    const outcome = drain(
      withFallback(gemini.model, mistral.model as never, { firstPartMs: 12_000 }),
      stop.signal,
    ).then(
      () => 'done',
      () => 'rejected',
    )
    await vi.advanceTimersByTimeAsync(1000)
    stop.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(await Promise.race([outcome, Promise.resolve('pending')])).toBe('rejected')
    expect(mistral.calls.stream).toBe(0)
  })

  it('takes over a silent stream that closes, rather than errs, when its bound ends it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const model = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doStream: async (o: { abortSignal?: AbortSignal }) => ({
        stream: new ReadableStream<Part>({
          start(controller) {
            controller.enqueue({ type: 'stream-start' })
            o.abortSignal?.addEventListener('abort', () => controller.close())
          },
        }),
      }),
    } as unknown as Fake
    const mistral = fake([rescue])
    const pending = drain(withFallback(model, mistral.model as never, { firstPartMs: 1000 }))
    await vi.advanceTimersByTimeAsync(1000)
    expect(await pending).toEqual(['text-delta', 'finish'])
  })

  it('lets an answer whose first part came in time run past the bound', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let push: ((p: Part | null) => void) | undefined
    const model = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doStream: async (o: { abortSignal?: AbortSignal }) => ({
        stream: new ReadableStream<Part>({
          start(controller) {
            controller.enqueue({ type: 'text-delta', delta: 'Bon' })
            push = (p) => (p ? controller.enqueue(p) : controller.close())
            o.abortSignal?.addEventListener('abort', () => controller.error(new Error('aborted')))
          },
        }),
      }),
    } as unknown as Fake
    const mistral = fake([rescue])
    const pending = drain(withFallback(model, mistral.model as never, { firstPartMs: 1000 }))
    await vi.advanceTimersByTimeAsync(5000)
    push?.({ type: 'text-delta', delta: 'jour' })
    push?.(null)
    expect(await pending).toEqual(['text-delta', 'text-delta'])
    expect(mistral.calls.stream).toBe(0)
  })

  it('asks Mistral alone during the cooldown after a takeover, then Gemini again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let clock = 0
    const gemini = fake([saturated(), saturated(), saturated(), text])
    const mistral = fake([rescue])
    const model = withFallback(gemini.model, mistral.model as never, {
      delays: [0, 0],
      cooldownMs: 300_000,
      now: () => clock,
    })
    await drain(model)
    expect(gemini.calls.stream).toBe(3)
    clock = 299_999
    expect(await drain(model)).toEqual(['text-delta', 'finish'])
    expect(gemini.calls.stream).toBe(3)
    expect(mistral.calls.stream).toBe(2)
    clock = 300_000
    expect(await drain(model)).toEqual(['stream-start', 'text-delta', 'finish'])
    expect(gemini.calls.stream).toBe(4)
  })
})

describe('the cooldown, for a generated call', () => {
  afterEach(() => vi.restoreAllMocks())

  it('asks Mistral alone after a takeover', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let generated = 0
    const gemini = {
      specificationVersion: 'v4',
      provider: 'f',
      modelId: 'f',
      supportedUrls: {},
      doGenerate: async () => {
        generated++
        throw saturated()
      },
    } as unknown as Fake
    let rescued = 0
    const mistral = {
      specificationVersion: 'v4',
      provider: 'm',
      modelId: 'm',
      supportedUrls: {},
      doGenerate: async () => {
        rescued++
        return { content: [], finishReason: 'stop', usage: {}, warnings: [] }
      },
    }
    const model = withFallback(gemini, mistral as never, { delays: [0, 0] }) as unknown as {
      doGenerate: (o: unknown) => Promise<unknown>
    }
    await model.doGenerate({ prompt: [] })
    expect(generated).toBe(3)
    await model.doGenerate({ prompt: [] })
    expect(generated).toBe(3)
    expect(rescued).toBe(2)
  })
})

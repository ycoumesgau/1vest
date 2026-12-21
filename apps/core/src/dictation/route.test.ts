import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { transcribeDictation } from './route'
import { wavOf } from './testing'
import { TRANSCRIPTION_BASE_URL, TRANSCRIPTION_MODEL } from './voxtral'
import { MAX_BYTES } from './wav'

const offered = { offered: true, longestSeconds: 120 }
const env = { MISTRAL_API_KEY: 'k'.repeat(32) }
const words = 'Le client souhaite un rendez-vous jeudi'

const phrase = (body: Uint8Array | string, type = 'audio/wav') =>
  new Request('http://core.test/v1/investor/dictation', {
    method: 'POST',
    headers: { 'content-type': type },
    body: typeof body === 'string' ? body : new Blob([new Uint8Array(body)]),
  })

type Seen = { url: string; headers: Headers; form: FormData }
function provider(answer: () => Response) {
  const seen: Seen[] = []
  const transport = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({
      url: String(url),
      headers: new Headers(init?.headers),
      form: init?.body as FormData,
    })
    return answer()
  }) as typeof fetch
  return { seen, transport }
}
const ok = () =>
  Response.json({ model: TRANSCRIPTION_MODEL, text: ` ${words}`, language: null, segments: [] })

describe('the transcription of a phrase', () => {
  const logs: string[] = []
  const spies = (['info', 'log', 'warn', 'error', 'debug'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    }),
  )
  afterEach(() => {
    logs.length = 0
  })
  afterAll(() => {
    for (const spy of spies) spy.mockRestore()
  })

  it('sends the audio to the EU endpoint, with the pinned model and the key, and answers the words', async () => {
    const { seen, transport } = provider(ok)
    const audio = wavOf(1.5)
    const response = await transcribeDictation(phrase(audio), offered, env, transport)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ text: words })
    expect(seen).toHaveLength(1)
    const [call] = seen
    expect(call?.url).toBe(`${TRANSCRIPTION_BASE_URL}/audio/transcriptions`)
    expect(call?.url.startsWith('https://api.eu.mistral.ai/')).toBe(true)
    expect(call?.headers.get('authorization')).toBe(`Bearer ${env.MISTRAL_API_KEY}`)
    expect(call?.form.get('model')).toBe('voxtral-mini-2602')
    const file = call?.form.get('file') as File
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio)
  })

  it('writes sizes and durations only: never the words, the audio or the key', async () => {
    const { transport } = provider(ok)
    await transcribeDictation(phrase(wavOf(2)), offered, env, transport)
    const failing = provider(() => Response.json({ message: `bad: ${words}` }, { status: 500 }))
    await transcribeDictation(phrase(wavOf(2)), offered, env, failing.transport)
    const written = logs.join('\n')
    expect(written.includes('dictation.phrase')).toBe(true)
    expect(written.includes('"seconds":2')).toBe(true)
    expect(written.includes('rendez-vous')).toBe(false)
    expect(written.includes(env.MISTRAL_API_KEY)).toBe(false)
  })

  it('answers 502 when the provider fails, with its status written and not its message', async () => {
    const { transport } = provider(() => Response.json({ message: words }, { status: 503 }))
    const response = await transcribeDictation(phrase(wavOf(1)), offered, env, transport)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'transcription_failed' })
    expect(logs.some((line) => line.includes('"status":503'))).toBe(true)
  })

  it('calls no provider when the dictation is off, or core holds no key', async () => {
    const { seen, transport } = provider(ok)
    const off = await transcribeDictation(
      phrase(wavOf(1)),
      { ...offered, offered: false },
      env,
      transport,
    )
    const keyless = await transcribeDictation(
      phrase(wavOf(1)),
      offered,
      { MISTRAL_API_KEY: ' ' },
      transport,
    )
    for (const response of [off, keyless]) {
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'dictation_unavailable' })
    }
    expect(seen).toHaveLength(0)
  })

  it('refuses what is not a phrase it takes, before the provider', async () => {
    const { seen, transport } = provider(ok)
    const cases: [Request, string][] = [
      [phrase(wavOf(1), 'application/json'), 'wav'],
      [phrase('{"text":"x"}', 'audio/wav'), 'format'],
      [phrase(wavOf(1, { rate: 48_000 })), 'format'],
      [phrase(wavOf(31)), 'too_long'],
      [phrase(new Uint8Array(0)), 'empty'],
    ]
    for (const [request, reason] of cases) {
      const response = await transcribeDictation(request, offered, env, transport)
      expect(response.status, reason).toBe(400)
      expect(await response.json()).toEqual({ error: 'invalid', fields: { audio: reason } })
    }
    expect(seen).toHaveLength(0)
  })

  it('reads a body sent without its length up to the bound only, and refuses it', async () => {
    const { seen, transport } = provider(ok)
    const chunk = new Uint8Array(64 * 1024)
    let pulled = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        // Far more than the bound, if it were read whole.
        if (pulled > 50 * MAX_BYTES) controller.close()
        else controller.enqueue(chunk)
      },
    })
    const request = new Request('http://core.test/v1/investor/dictation', {
      method: 'POST',
      headers: { 'content-type': 'audio/wav' },
      body,
      duplex: 'half',
    } as RequestInit)
    const response = await transcribeDictation(request, offered, env, transport)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'invalid', fields: { audio: 'too_long' } })
    expect(pulled < 2 * MAX_BYTES).toBe(true)
    expect(seen).toHaveLength(0)
  })

  it('gives the provider a bounded time: past it, 502 with no status', async () => {
    const hanging = (async (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
      })) as typeof fetch
    const response = await transcribeDictation(phrase(wavOf(1)), offered, env, hanging, 50)
    expect(response.status).toBe(502)
    expect(logs.some((line) => line.includes('"status":null'))).toBe(true)
  })
})

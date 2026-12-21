import { createHash } from 'node:crypto'
import { createVertex } from '@ai-sdk/google-vertex'
import { createMistral } from '@ai-sdk/mistral'
import { defaultSettingsMiddleware, type LanguageModel, wrapLanguageModel } from 'ai'
import { TRANSCRIPTION_BASE_URL } from '../dictation/voxtral'

/**
 * Claire's model (lot 4, #144), as the inference ADR decides (accepted on 2 December 2026, the
 * model bench #373): Gemini 3.8 Flash on Vertex AI's `eu` multi-region, called through the AI
 * SDK from `core` only, with `core`'s own service account; no telemetry. A change of model is a
 * reviewed one-line change.
 *
 * The host is pinned, whatever the environment holds: the SDK would switch to Express mode on
 * the global host when `GOOGLE_VERTEX_API_KEY` is set, and would read its region from
 * `GOOGLE_VERTEX_LOCATION`. An empty `apiKey` keeps it on the service account's token, and
 * the base URL is written out on the EU host.
 */
export const ASSISTANT_BASE_URL = 'https://aiplatform.eu.rep.googleapis.com'
export const ASSISTANT_MODEL = 'gemini-3.8-flash'
/** The previous model, Mistral Large 4 on its EU endpoint, kept as the way out when Gemini is saturated. */
export const FALLBACK_MODEL = 'mistral-large-4-0'
const LOCATION = 'eu'

/**
 * « low » thinking: measured on 7 December 2026, the default level of Gemini 3.8 Flash passed
 * the bench's 180 s bound on a test question (44 s in `low`; a turn's own bound is 120 s). Claire's tools and her answers need
 * no longer reasoning.
 */
export const ASSISTANT_THINKING_LEVEL = 'low'

/** A service account's key, the only credentials taken: no file, URL or program it would name. */
function serviceAccount(raw: string): Record<string, unknown> | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const key = parsed as Record<string, unknown>
  if (key.type !== 'service_account') return null
  if (typeof key.client_email !== 'string' || typeof key.private_key !== 'string') return null
  return key
}

/** One provider per key: its token is fetched once and renewed by the auth library. */
let built: { project: string; raw: string; mistral: string; model: LanguageModel } | undefined

/**
 * The model, or null without `GOOGLE_VERTEX_PROJECT` or a service account's key in
 * `GOOGLE_APPLICATION_CREDENTIALS_JSON`: the routes then answer 503 and the screens offer no chat.
 */
export function assistantModel(
  env: Record<string, string | undefined> = process.env,
): LanguageModel | null {
  const project = env.GOOGLE_VERTEX_PROJECT?.trim()
  const raw = env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim()
  const mistralKey = env.MISTRAL_API_KEY?.trim() ?? ''
  if (!project || !raw) return null
  if (built?.project === project && built.raw === raw && built.mistral === mistralKey) {
    return built.model
  }
  const credentials = serviceAccount(raw)
  if (!credentials) return null
  const vertex = createVertex({
    project,
    location: LOCATION,
    apiKey: '',
    baseURL: `${ASSISTANT_BASE_URL}/v1beta1/projects/${project}/locations/${LOCATION}/publishers/google`,
    googleAuthOptions: { credentials },
  })(ASSISTANT_MODEL)
  const model = wrapLanguageModel({
    model: mistralKey ? withFallback(vertex, mistralFallback(mistralKey)) : vertex,
    middleware: defaultSettingsMiddleware({
      settings: {
        providerOptions: {
          vertex: { thinkingConfig: { thinkingLevel: ASSISTANT_THINKING_LEVEL } },
        },
      },
    }),
  })
  built = { project, raw, mistral: mistralKey, model }
  return model
}

type Fallback = ReturnType<ReturnType<typeof createMistral>>
type Primary = ReturnType<ReturnType<typeof createVertex>>

function mistralFallback(apiKey: string): Fallback {
  return createMistral({ apiKey, baseURL: TRANSCRIPTION_BASE_URL })(FALLBACK_MODEL)
}

/** The pauses before Gemini is asked again after a saturated answer: 2 s, then 4 s. */
export const SATURATION_RETRY_DELAYS_MS: readonly number[] = [2000, 4000]

/**
 * How long a call waits for Gemini's first part. Measured in production on 8 December 2026: a
 * saturated Gemini held each call about 30 s before its 429, so three attempts took 96 s of a
 * turn's 120. In « low » thinking its first part comes in 2 to 9 s; a call silent past this is
 * saturated, and Mistral takes it over at once.
 */
export const FIRST_PART_MS = 12_000

/**
 * After a takeover, how long every call goes to Mistral without asking Gemini: its saturation
 * comes by waves, and each call it holds costs the person seconds of a turn's steps.
 */
export const SATURATION_COOLDOWN_MS = 5 * 60_000

/**
 * Mistral takes tool-call ids of nine letters and digits only; Gemini's are longer. A takeover
 * in the middle of a turn hands Mistral the tool calls Gemini made, so their ids are rewritten,
 * the same way for a call and for its result.
 */
const nineChars = (id: string) =>
  BigInt(`0x${createHash('sha256').update(id).digest('hex').slice(0, 14)}`)
    .toString(36)
    .padStart(9, '0')
    .slice(0, 9)

export function forMistral<P extends { prompt: unknown }>(params: P): P {
  const prompt = (params.prompt as { content?: unknown }[]).map((message) =>
    Array.isArray(message.content)
      ? {
          ...message,
          content: message.content.map((part: { toolCallId?: string }) =>
            typeof part.toolCallId === 'string'
              ? { ...part, toolCallId: nineChars(part.toolCallId) }
              : part,
          ),
        }
      : message,
  )
  return { ...params, prompt }
}

/** What a saturated Gemini answers: 429 « Resource exhausted », or 503 when it is overloaded. */
function saturated(error: unknown): boolean {
  const status = (error as { statusCode?: unknown } | null)?.statusCode
  if (status === 429 || status === 503) return true
  // A 200 stream whose first part is an error (a 429 said inside the stream).
  const body = error as { code?: unknown; error?: { code?: unknown } } | null
  const code = body?.error?.code ?? body?.code
  return code === 429 || code === 503
}

function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    signal?.addEventListener('abort', done)
  })
}

type Part = { type: string; error?: unknown }
/** The parts that say nothing yet: a stream is « begun » only from its first content. */
const PREAMBLE = new Set(['stream-start', 'response-metadata', 'raw'])

/**
 * Reads the stream up to its first content part. Returns the parts read and whether that part
 * was an error saturated Gemini said inside a 200 stream; the reader is handed back for the rest.
 */
async function peek(stream: ReadableStream<Part>, signal?: AbortSignal) {
  const reader = stream.getReader()
  const read: Part[] = []
  // A stream that ignores the signal is cancelled here: the wait ends with the signal.
  let stop = () => {}
  const stopped = new Promise<never>((_, reject) => {
    stop = () => {
      reject(signal?.reason)
      void reader.cancel(signal?.reason).catch(() => {})
    }
  })
  stopped.catch(() => {})
  if (signal?.aborted) stop()
  else signal?.addEventListener('abort', stop, { once: true })
  // Past the first part, the handed-on stream is the turn's to cancel, not this wait's.
  const done = (out: { reader: typeof reader; read: Part[]; failed: boolean }) => {
    signal?.removeEventListener('abort', stop)
    return out
  }
  for (;;) {
    const next = await Promise.race([reader.read(), stopped])
    // Cancelled by the signal: the read ends as « done », and the call is not answered.
    if (next.done && signal?.aborted) throw signal.reason
    if (next.done) return done({ reader, read, failed: false })
    read.push(next.value)
    if (PREAMBLE.has(next.value.type)) continue
    return done({
      reader,
      read,
      failed: next.value.type === 'error' && saturated(next.value.error),
    })
  }
}

/** Gemini said nothing before `FIRST_PART_MS`: saturated, as a 429 is. */
class Silent extends Error {
  readonly statusCode = 'silent'
}

/** The signal of the call, and Gemini's own bound to its first part. */
function bounded(signal: AbortSignal | undefined, ms: number) {
  const own = new AbortController()
  const timer = setTimeout(() => own.abort(new Silent('no first part in time')), ms)
  return {
    signal: signal ? AbortSignal.any([signal, own.signal]) : own.signal,
    silent: () => own.signal.aborted,
    // The first part came: the call runs on to its end, under the turn's own bound only.
    clear: () => clearTimeout(timer),
  }
}

export type FallbackOptions = {
  delays?: readonly number[]
  firstPartMs?: number
  cooldownMs?: number
  now?: () => number
}

/**
 * Gemini on Vertex has no quota of the project's own: its shared capacity saturates by waves
 * (429 « Resource exhausted » on 7 December 2026, each held about 30 s on 8 December). A call it
 * answers saturated (429 or 503, as a refused request or as an error that opens the stream) is
 * asked again after 2 s, then 4 s, then taken over by the fallback instead of ending the turn in
 * an error. A streamed call that says nothing within `FIRST_PART_MS` is saturated too, and taken over at
 * once. After a takeover, every call goes to the fallback for `SATURATION_COOLDOWN_MS`, without
 * asking Gemini (a generated call, without first parts, has no such bound: the cooldown only). Any other error (a revoked key, a bad request) is not hidden: it stands. Only a
 * call refused before its first word is taken over: a stream already begun is never replayed, so
 * a person never reads two beginnings, and a cancelled call is never taken over. Each takeover is
 * logged with its status, never the message.
 */
export function withFallback(
  primary: Primary,
  fallback: Fallback,
  options: FallbackOptions | readonly number[] = {},
): ReturnType<typeof wrapLanguageModel> {
  const o = Array.isArray(options)
    ? { delays: options as readonly number[] }
    : (options as FallbackOptions)
  const delays = o.delays ?? SATURATION_RETRY_DELAYS_MS
  const firstPartMs = o.firstPartMs ?? FIRST_PART_MS
  const cooldownMs = o.cooldownMs ?? SATURATION_COOLDOWN_MS
  const now = o.now ?? Date.now
  /** Until when Gemini is not asked: the end of the last takeover's cooldown. */
  let resting = 0
  const rests = () => now() < resting
  const takeOver = (status: unknown) => {
    resting = now() + cooldownMs
    console.warn(`assistant: Gemini saturated (${String(status ?? 'unknown')}), Mistral takes over`)
  }
  return wrapLanguageModel({
    model: primary,
    middleware: {
      specificationVersion: 'v4',
      wrapGenerate: async ({ doGenerate, params }) => {
        if (rests()) return fallback.doGenerate(forMistral(params))
        for (let attempt = 0; ; attempt++) {
          try {
            return await doGenerate()
          } catch (error) {
            if (params.abortSignal?.aborted || !saturated(error)) throw error
            if (attempt >= delays.length) {
              takeOver((error as { statusCode?: unknown }).statusCode)
              return fallback.doGenerate(forMistral(params))
            }
            await pause(delays[attempt] ?? 0, params.abortSignal)
            // Another call took over during the pause: Gemini is not asked again.
            if (rests() && !params.abortSignal?.aborted) {
              return fallback.doGenerate(forMistral(params))
            }
          }
        }
      },
      wrapStream: async ({ params, model }) => {
        if (rests()) return fallback.doStream(forMistral(params))
        for (let attempt = 0; ; attempt++) {
          let failure: unknown
          const bound = bounded(params.abortSignal, firstPartMs)
          try {
            const result = await model.doStream({ ...params, abortSignal: bound.signal })
            const { reader, read, failed } = await peek(
              result.stream as ReadableStream<Part>,
              bound.signal,
            )
            bound.clear()
            if (!failed) {
              let i = 0
              const stream = new ReadableStream({
                async pull(controller) {
                  if (i < read.length) return controller.enqueue(read[i++])
                  const next = await reader.read()
                  if (next.done) controller.close()
                  else controller.enqueue(next.value)
                },
                cancel: (reason) => reader.cancel(reason),
              })
              return { ...result, stream: stream as typeof result.stream }
            }
            await reader.cancel()
            failure = read[read.length - 1]?.error
          } catch (error) {
            bound.clear()
            if (params.abortSignal?.aborted) throw error
            // Silent past its bound: saturated, and not asked again.
            if (bound.silent()) {
              takeOver('silent')
              return fallback.doStream(forMistral(params))
            }
            if (!saturated(error)) throw error
            failure = error
          }
          if (params.abortSignal?.aborted) throw failure
          if (attempt >= delays.length) {
            takeOver((failure as { statusCode?: unknown } | undefined)?.statusCode)
            return fallback.doStream(forMistral(params))
          }
          await pause(delays[attempt] ?? 0, params.abortSignal)
          // Another call took over during the pause: Gemini is not asked again.
          if (rests() && !params.abortSignal?.aborted) {
            return fallback.doStream(forMistral(params))
          }
        }
      },
    },
  })
}

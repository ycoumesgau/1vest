import { type Locale, say } from '../texts.js'
import { type Brain, PAUSE } from './brain.js'
import { elisions } from './elision.js'
import { spokenStep, stepOf } from './steps.js'

/**
 * The session's ticket to `core`'s assistant, from the job's dispatch metadata, which `core` wrote
 * when it opened the room (`docs/adr/2026-12-01-video-session.md`): the conversation, shared with
 * the chat, and the turn token that speaks for its user in it only.
 */
export type CoreTicket = { conversationId: string; turnToken: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const TOKEN = /^vt1\.[A-Za-z0-9_-]{1,600}\.[A-Za-z0-9_-]{43}$/

/** The ticket of a job's metadata, or null: a room `core` did not open carries none. */
export function ticketOf(metadata: string | undefined): CoreTicket | null {
  if (!metadata) return null
  try {
    const value = JSON.parse(metadata) as Partial<CoreTicket>
    if (typeof value.conversationId !== 'string' || !UUID.test(value.conversationId)) return null
    if (typeof value.turnToken !== 'string' || !TOKEN.test(value.turnToken)) return null
    return { conversationId: value.conversationId, turnToken: value.turnToken }
  } catch {
    return null
  }
}

/** The call id of what `core` read ahead of a turn (portfolio, actions), told only for its sources. */
const PRELOADED = 'preload-'

/** The header that carries the worker's own secret, beside the turn token (`core`'s name). */
export const WORKER_SECRET_HEADER = 'x-video-worker-secret'

/**
 * How long a turn may take before she says she cannot answer: `core`'s own bound is 120 s, from
 * the attempt it takes; a question that waited for another answer (`busyMs`) has that time more.
 */
export const TURN_TIMEOUT_MS = 125_000

/** What the portal is told once `core` holds a turn: the views it drew, for INV-91 to show. */
export type TurnKept = { type: 'kept'; views: string[] }

export type CoreBrainOptions = {
  coreUrl: string
  ticket: CoreTicket
  workerSecret: string
  /** After each answer `core` streamed to its end: the portal reloads the conversation. */
  onKept?: (kept: TurnKept) => void
  /** A turn's delays at `core`, in numbers only: where its time goes (the owner's test, 7 December 2026). */
  onTiming?: (timing: CoreTiming | WarmTiming) => void
  fetch?: typeof fetch
  /** How long a question waits for another answer under way (409 `answering`), asked each `retryMs`. */
  busyMs?: number
  retryMs?: number
}

/** A question asked while another answer is under way waits this long for it, at most. */
export const BUSY_MS = 30_000
/** And asks again this often meanwhile. */
export const RETRY_MS = 1000

const bodyOf = (answer: Response) => answer.json().catch(() => null) as Promise<unknown>

/** Waits `ms`, or rejects once `signal` is aborted (the user moved on). */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })

/**
 * A turn's delays, from the request: `core`'s answer (`responseMs`), its first word
 * (`firstWordMs`, -1 when none came) and its end (`totalMs`); `tools` counts the tools it ran.
 */
export type CoreTiming = {
  step: 'core'
  responseMs: number
  firstWordMs: number
  totalMs: number
  tools: number
  ok: boolean
}

/** The wake-up of `core` as the session opens: how long, and its status (0 when it failed). */
export type WarmTiming = { step: 'warm'; ms: number; status: number }

/** How long the wake-up may take: `core` gives its model 10 s, and starts cold first. */
export const WARM_TIMEOUT_MS = 20_000

/** The line a refused turn is answered with (`core`'s 429 cap, 409 `answering`, or a failure). */
function refusalOf(status: number, body: unknown) {
  if (status === 429) return 'video_assistant.cap' as const
  const refusal = (body ?? {}) as { error?: unknown; status?: unknown }
  if (status === 409 && refusal.error === 'wrong_status' && refusal.status === 'answering')
    return 'video_assistant.busy' as const
  return 'video_assistant.failed' as const
}

type Chunk = { type?: unknown; delta?: unknown; toolCallId?: unknown; toolName?: unknown }

/** The `data:` chunks of a server-sent event stream, as JSON; `[DONE]` and noise are skipped. */
async function* chunksOf(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const decoder = new TextDecoder()
  let pending = ''
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true })
    let end = pending.indexOf('\n')
    while (end >= 0) {
      const line = pending.slice(0, end).trim()
      pending = pending.slice(end + 1)
      end = pending.indexOf('\n')
      if (!line.startsWith('data:')) continue
      const data = line.slice('data:'.length).trim()
      if (!data || data === '[DONE]') continue
      try {
        yield JSON.parse(data) as Chunk
      } catch {
        // A line this worker cannot read is skipped, as the portal's reader does.
      }
    }
  }
}

/**
 * `core`'s assistant as the session's brain (the owner's choice of 1 December 2026 on #374):
 * each finished turn goes to `POST /v1/investor/assistant/conversations/{id}/spoken-turns` (the turns route whose request, stopped, stops the turn; lot 4) with the turn
 * token and the worker's secret, on the video channel. `core` reads the conversation's history,
 * written and spoken alike, runs the model and the tools under the user's rights, keeps both
 * sides of the turn, and streams the answer, whose text she speaks as it comes, pausing where a
 * tool starts after words (`PAUSE`). The worker keeps
 * nothing and sends `core` no history of its own. Another answer under way (409 `answering`) is
 * most often this voice's own earlier question, stopped by the worker while `core` still held it:
 * the turn is asked again each second, `busyMs` at most, then said as busy. A refusal or a failure
 * is said in one fixed line: the day's cap (429), still busy, anything else. Aborted by `signal`,
 * the request ends: `core` keeps what it had said.
 */
export function coreBrain(options: CoreBrainOptions): Brain {
  const call = options.fetch ?? fetch
  const busyMs = options.busyMs ?? BUSY_MS
  const retryMs = options.retryMs ?? RETRY_MS
  const url = `${options.coreUrl.replace(/\/+$/, '')}/v1/investor/assistant/conversations/${options.ticket.conversationId}/spoken-turns`
  return {
    async warm() {
      const started = performance.now()
      let status = 0
      try {
        const woken = await call(url, {
          method: 'GET',
          headers: {
            authorization: `Bearer ${options.ticket.turnToken}`,
            [WORKER_SECRET_HEADER]: options.workerSecret,
          },
          signal: AbortSignal.timeout(WARM_TIMEOUT_MS),
          redirect: 'error',
        })
        status = woken.status
        await woken.body?.cancel()
      } catch {
        // Not woken: the first question starts it, as before.
      }
      options.onTiming?.({ step: 'warm', ms: Math.round(performance.now() - started), status })
    },
    async *reply({ locale, text, signal }: { locale: Locale; text: string; signal?: AbortSignal }) {
      const words = text.trim()
      if (!words || signal?.aborted) return
      const controller = new AbortController()
      const stop = () => controller.abort()
      signal?.addEventListener('abort', stop, { once: true })
      let late = false
      const timer = setTimeout(() => {
        late = true
        controller.abort()
      }, TURN_TIMEOUT_MS + busyMs)
      let spoke = false
      // Words said since the last pause: a tool that starts after them pauses the answer.
      let saying = false
      const views: string[] = []
      const tools = new Map<string, string>()
      const started = performance.now()
      const since = () => Math.round(performance.now() - started)
      let responseMs = -1
      let firstWordMs = -1
      let ok = false
      // The apostrophes the model dropped, put back before the voice spells the letter.
      const spoken = elisions(locale)
      const ask = () =>
        call(url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${options.ticket.turnToken}`,
            [WORKER_SECRET_HEADER]: options.workerSecret,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ text: words.slice(0, 2000), channel: 'video', locale }),
          signal: controller.signal,
          // The secret goes to `core` only: a redirect is refused, never followed.
          redirect: 'error',
        })
      try {
        let answer = await ask()
        let refusal =
          answer.ok && answer.body ? null : refusalOf(answer.status, await bodyOf(answer))
        // Another answer under way (the one before, which `core` ends, or the written chat's):
        // asked again until it is over, rather than refused aloud.
        while (refusal === 'video_assistant.busy' && since() < busyMs) {
          await pause(retryMs, controller.signal)
          answer = await ask()
          refusal = answer.ok && answer.body ? null : refusalOf(answer.status, await bodyOf(answer))
        }
        responseMs = since()
        if (refusal || !answer.body) {
          yield say(refusal ?? 'video_assistant.failed', locale)
          return
        }
        let failed = false
        for await (const chunk of chunksOf(answer.body)) {
          if (chunk.type === 'text-delta' && typeof chunk.delta === 'string' && chunk.delta) {
            if (!spoke) firstWordMs = since()
            spoke = true
            saying = true
            const said = spoken.push(chunk.delta)
            if (said) yield said
          } else if (
            (chunk.type === 'tool-input-start' || chunk.type === 'tool-input-available') &&
            typeof chunk.toolCallId === 'string' &&
            typeof chunk.toolName === 'string'
          ) {
            // What `core` read ahead of the turn, told for its sources at the end: no step, no pause.
            if (chunk.toolCallId.startsWith(PRELOADED)) continue
            const first = !tools.has(chunk.toolCallId)
            tools.set(chunk.toolCallId, chunk.toolName)
            // Before her first word, she says what she is doing, as the chat shows it (#870).
            const step = first && !spoke ? stepOf(chunk.toolName) : null
            if (step) yield { step: spokenStep(say(step, locale)) }
            if (saying) {
              saying = false
              const rest = spoken.flush()
              if (rest) yield rest
              yield PAUSE
            }
          } else if (
            chunk.type === 'tool-output-available' &&
            typeof chunk.toolCallId === 'string' &&
            tools.get(chunk.toolCallId) === 'render_view'
          ) {
            views.push(chunk.toolCallId)
          } else if (chunk.type === 'error') failed = true
        }
        const rest = spoken.flush()
        if (rest) yield rest
        if (failed && !spoke) yield say('video_assistant.failed', locale)
        ok = !failed
        options.onKept?.({ type: 'kept', views })
      } catch {
        // `core` unreachable, or too slow: she says so, unless she already started answering;
        // then the word held for its apostrophe ends what she said, unless the user moved on.
        const rest = spoken.flush()
        if (rest && !signal?.aborted) yield rest
        if (!spoke && (late || !controller.signal.aborted))
          yield say('video_assistant.failed', locale)
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', stop)
        controller.abort()
        options.onTiming?.({
          step: 'core',
          responseMs,
          firstWordMs,
          totalMs: since(),
          tools: tools.size,
          ok,
        })
      }
    },
  }
}

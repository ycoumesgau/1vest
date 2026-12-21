import type { ReadableStream } from 'node:stream/web'
import type { IPAPhoneme } from '@mistralai/mistralai/models/components'
import { Assistant, BrainSlot } from './assistant.js'
import type { Brain, Turn } from './brain/brain.js'
import { chooseBrain } from './brain/choose.js'
import type { CoreTicket, TurnKept } from './brain/core.js'
import { type Config, describe, directKey, isHosted, RUNWAY_API_URL } from './config.js'
import type { Engines } from './engines.js'
import { type MoodClient, mistralMood } from './mood.js'
import { type DEBUG_RECORD, recordFor, runwayMaxDuration, sessionClock } from './session.js'
import { type Locale, say } from './texts.js'
import { PRONUNCIATIONS } from './voice.js'

/** What a job gives the session: its room, the user's locale, and how to end. */
export type Job = {
  room: string
  locale: Locale
  /** Hosted speech engines a test room asked for (`enginesFor`); Mistral's otherwise. */
  engines: Engines
  shutdown(reason: string): void
  onShutdown(callback: () => Promise<void>): void
  /** The ticket `core`'s dispatch carried (`ticketOf`), null in a test room. */
  ticket: CoreTicket | null
  /** Sends a small JSON message to the user on a data topic (the time left, a turn kept). */
  publish(topic: string, message: SessionMessage | TurnKept): void
}

/**
 * What the portal hears on `assistant.session`, to show the time left (#389, #395): `started`
 * with the session's end, `ending` when the warning is said, `closing` with the closing line.
 */
export type SessionMessage =
  | { type: 'started'; endsAt: string; seconds: number }
  | { type: 'ending'; endsAt: string }
  | { type: 'closing'; reason: 'time_over' | 'user_stopped' }

export const SESSION_TOPIC = 'assistant.session'

/**
 * What the portal hears on `assistant.turn` once `core` holds a turn (`TurnKept`): it reloads the
 * conversation, the chat's, so the transcript and the views drawn are on screen (INV-91) and in
 * the written thread when the person goes on in writing.
 */
export const TURN_TOPIC = 'assistant.turn'

type Speech = { waitForPlayout(): Promise<void>; interrupt(): void }

/** The pieces of LiveKit, Mistral and Runway the session uses, made by `agent.ts` (fakes in tests). */
export type Parts = {
  mistral(options: { apiKey: string; serverURL: string }): unknown
  stt(options: { model: string; language: Locale; client: unknown }): unknown
  tts(options: {
    model: string
    voice: string
    expressiveness: number
    phonemeHints: Record<string, IPAPhoneme[]>
    client: unknown
  }): unknown
  /**
   * A speech engine LiveKit hosts (LiveKit Inference), or, with the owner's `apiKey` for its
   * provider, the same model called at the provider directly.
   */
  hostedStt(options: { model: string; language: Locale; apiKey?: string }): unknown
  hostedTts(options: { model: string; voice: string; language: Locale; apiKey?: string }): unknown
  session(options: { stt: unknown; tts: unknown; llm: BrainSlot }): {
    start(options: {
      agent: Assistant
      record: { [K in keyof typeof DEBUG_RECORD]?: boolean }
      /** Captions: the transcriptions sent to the room (INV-91). */
      captions: boolean
    }): Promise<void>
    say(text: string | ReadableStream<string>, options: { allowInterruptions: boolean }): Speech
    /** Stops what is being said and what waits to be said, so the closing line comes at once. */
    interrupt(): void
    /** The library's own session, which Runway's plugin attaches to. */
    raw: unknown
  }
  avatar(options: { avatarId: string; apiKey: string; apiUrl: string; maxDuration: number }): {
    start(raw: unknown): Promise<void>
    /** Resolves when Runway's avatar has published its video, or after a time limit. */
    ready(): Promise<void>
  }
  /** Waits; a fake in tests. */
  wait(seconds: number): Promise<void>
  /** Logs a line the agent's logs show (LiveKit's logger: a job's `console` does not reach them). */
  info(message: string, fields: object): void
}

/**
 * How long the greeting waits once Runway's video is up: in the first test (1 December 2026), the
 * lips trailed the greeting's sound by 3.8 s (Runway's playback latency on that line, then 0).
 */
export const GREETING_WARMUP_SECONDS = 3

/**
 * How long before the session's end the closing line starts. The line lasts about eight seconds;
 * the job ends at the session's end at the latest, which is Runway's limit (`runwayMaxDuration`).
 */
export const CLOSING_LEAD_SECONDS = 15

/**
 * How long before the closing line the assistant warns and offers to stop: the owner asked for
 * « quelques dizaines de secondes » (#374); thirty leave time to answer, and the line says so.
 */
export const WARNING_SECONDS = 30

/**
 * One video session: the brain the settings name, the speech engines the settings or a test room name, Runway's avatar
 * on its pinned host, recording off, the opening line first (she is an AI, brand guide 7.1), a
 * warning 45 s before the end that offers to stop, and the clock that closes the session with
 * thanks 15 s before the end, with a hard stop at the end if the closing line never ends. The
 * time counts from Runway's start, where Runway's own limit starts too.
 */
export async function runSession(job: Job, config: Config, parts: Parts) {
  const brain: Brain = chooseBrain(
    config,
    job.room,
    job.ticket,
    (kept) => job.publish(TURN_TOPIC, kept),
    (timing) => parts.info('video-assistant: timing', timing),
  )
  parts.info('video-assistant: session', describe(config))
  // `core` woken while Runway starts and the greeting plays, never awaited.
  void brain.warm?.()
  const history: Turn[] = []
  const client = parts.mistral({
    apiKey: config.MISTRAL_API_KEY,
    serverURL: config.MISTRAL_SERVER_URL,
  })
  // A test room's engines win (`enginesFor`); otherwise the settings', hosted by LiveKit or Mistral's.
  if (job.engines.stt || job.engines.tts) parts.info('video-assistant: test engines', job.engines)
  const keyFor = (model: string) => {
    const apiKey = directKey(config, model)
    return apiKey ? { apiKey } : {}
  }
  const sttModel = job.engines.stt ?? config.VIDEO_STT_MODEL
  const tts = job.engines.tts ?? { model: config.VIDEO_TTS_MODEL, voice: config.VIDEO_TTS_VOICE }
  const session = parts.session({
    stt: isHosted(sttModel)
      ? parts.hostedStt({ model: sttModel, language: job.locale, ...keyFor(sttModel) })
      : parts.stt({ model: sttModel, language: job.locale, client }),
    tts: isHosted(tts.model)
      ? parts.hostedTts({ ...tts, language: job.locale, ...keyFor(tts.model) })
      : parts.tts({
          ...tts,
          expressiveness: config.VIDEO_TTS_EXPRESSIVENESS,
          phonemeHints: PRONUNCIATIONS,
          client,
        }),
    llm: new BrainSlot(),
  })
  const avatar = parts.avatar({
    avatarId: config.VIDEO_AVATAR_ID,
    apiKey: config.RUNWAYML_API_SECRET,
    apiUrl: RUNWAY_API_URL,
    maxDuration: runwayMaxDuration(config.VIDEO_SESSION_SECONDS),
  })
  // Runway's `maxDuration` runs from its session's creation, in `avatar.start`: so does ours.
  const startedAt = Date.now()
  await avatar.start(session.raw)
  const assistant = new Assistant(brain, job.locale, history)
  // The family of the user's words chooses the wait line (the owner, 8 December 2026): Mistral
  // Small on the EU host, the client the speech engines share. Logged as a family and a delay only.
  const mood = mistralMood(client as MoodClient)
  assistant.mood = async (text, signal) => {
    const at = performance.now()
    const family = await mood(text, signal)
    parts.info('video-assistant: mood', { family, ms: Math.round(performance.now() - at) })
    return family
  }
  // An answer's parts after a pause are speeches of their own, which the user may interrupt.
  assistant.speak = (words) => {
    try {
      return session.say(words, { allowInterruptions: true })
    } catch {
      // The session closed under the answer: there is no one left to say it to.
      return undefined
    }
  }
  try {
    await session.start({
      agent: assistant,
      record: recordFor(config.VIDEO_DEBUG_RECORD, job.room),
      captions: true,
    })
  } catch (error) {
    // Runway bills until its session closes: end the job, which closes it.
    job.shutdown('session_start_failed')
    throw error
  }

  const seconds = config.VIDEO_SESSION_SECONDS
  const endsAt = new Date(startedAt + seconds * 1000).toISOString()
  const left = seconds - (Date.now() - startedAt) / 1000
  let hardStop: ReturnType<typeof setTimeout> | undefined
  let closed = false
  /**
   * Says a line from a clock. A user who left closes LiveKit's session but not the job, and the
   * library then throws: the job ends there, rather than on an error thrown inside a timer.
   */
  const speak = (
    key: 'video_assistant.greeting' | 'video_assistant.warning' | 'video_assistant.closing',
  ) => {
    try {
      return session.say(say(key, job.locale), { allowInterruptions: false })
    } catch {
      job.shutdown('session_closed')
      return undefined
    }
  }
  const close = (reason: 'time_over' | 'user_stopped') => {
    if (closed) return
    closed = true
    warning.stop()
    clock.stop()
    assistant.offeredToStop = false
    // Nothing more of an answer after the thanks, even a part still being looked up.
    assistant.hush()
    const shutdownReason = reason === 'time_over' ? 'session_time_over' : 'session_user_stopped'
    const end = () => {
      clearTimeout(hardStop)
      job.shutdown(shutdownReason)
    }
    hardStop = setTimeout(end, CLOSING_LEAD_SECONDS * 1000)
    job.publish(SESSION_TOPIC, { type: 'closing', reason })
    // The thanks are not queued behind an answer still playing: it would push them past the end.
    session.interrupt()
    void speak('video_assistant.closing')?.waitForPlayout().finally(end)
  }
  /** The greeting, once: she says she is an AI before anything else (brand guide 7.1). */
  const greet = () => {
    if (assistant.greeted) return
    speak('video_assistant.greeting')
    assistant.greeted = true
  }
  const closeIn = left - CLOSING_LEAD_SECONDS
  const warning = sessionClock(closeIn - WARNING_SECONDS, () => {
    // A slow start may bring the warning before the avatar is up: the greeting goes first.
    greet()
    job.publish(SESSION_TOPIC, { type: 'ending', endsAt })
    // The offer stands once the user has heard it, not while an answer still plays before it.
    void speak('video_assistant.warning')
      ?.waitForPlayout()
      .then(() => {
        if (!closed) assistant.offeredToStop = true
      })
  })
  const clock = sessionClock(closeIn, () => close('time_over'))
  assistant.onStopAccepted = () => close('user_stopped')
  job.onShutdown(async () => {
    warning.stop()
    clock.stop()
    clearTimeout(hardStop)
    assistant.hush()
    history.length = 0
  })

  job.publish(SESSION_TOPIC, { type: 'started', endsAt, seconds })
  // The greeting waits for the avatar's video, then lets it settle, so the lips follow the sound.
  await avatar.ready()
  await parts.wait(GREETING_WARMUP_SECONDS)
  if (!closed) greet()
}

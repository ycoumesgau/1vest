import { fileURLToPath } from 'node:url'
import {
  cli,
  defineAgent,
  inference,
  type JobContext,
  log,
  ServerOptions,
  voice,
} from '@livekit/agents'
import * as cartesia from '@livekit/agents-plugin-cartesia'
import * as deepgram from '@livekit/agents-plugin-deepgram'
import * as mistral from '@livekit/agents-plugin-mistralai'
import * as runway from '@livekit/agents-plugin-runway'
import * as silero from '@livekit/agents-plugin-silero'
import {
  type RemoteParticipant,
  type RemoteTrackPublication,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node'
import { Mistral } from '@mistralai/mistralai'
import { ticketOf } from './brain/core.js'
import { readConfig } from './config.js'
import { enginesFor } from './engines.js'
import { type Job, type Parts, runSession } from './run.js'
import { localeOf } from './texts.js'
import { timing } from './timing.js'

/** Explicit dispatch: only rooms that name this agent get it (`core` names it, #395). */
export const AGENT_NAME = 'video-assistant'

/** How long a silence must last before her turn: 1.2 s when the model hears an end, 4 s at most. */
export const ENDPOINTING = { mode: 'fixed', minDelay: 1200, maxDelay: 4000 } as const

/**
 * LiveKit Inference's gateway, pinned, so that `LIVEKIT_INFERENCE_URL` in the environment cannot
 * move the audio and the text elsewhere (the library's default, `@livekit/agents` 1.11.0).
 */
export const INFERENCE_URL = 'https://agent-gateway.livekit.cloud/v1'

/**
 * Deepgram's EU host, pinned: with the owner's own key, the audio is heard in the EU and never
 * falls back elsewhere (Deepgram's regional endpoints). Cartesia offers its EU host to enterprise
 * accounts only: its default host routes to the nearest region, from the worker's Frankfurt.
 */
export const DEEPGRAM_EU_URL = 'wss://api.eu.deepgram.com'
export const CARTESIA_URL = 'https://api.cartesia.ai'

/** Voxtral realtime's delay target (Mistral accepts 80 to 2400 ms; its default is longer). */
export const STT_STREAMING_DELAY_MS = 240

/** The library classes `makeParts` builds from; replaced by recording fakes in tests. */
export const LIBRARIES = {
  Mistral,
  STT: mistral.STT,
  TTS: mistral.TTS,
  AgentSession: voice.AgentSession,
  AvatarSession: runway.AvatarSession,
  TurnDetector: inference.TurnDetector,
  HostedSTT: inference.STT,
  HostedTTS: inference.TTS,
  DirectSTT: deepgram.STT,
  DirectTTS: cartesia.TTS,
  /** LiveKit's logger: a job's own `console` output does not reach `lk agent logs`. */
  info: (message: string, fields: object) => log().info(fields, message),
}

type Libraries = typeof LIBRARIES
type Room = JobContext['room']

/**
 * The real parts of a session: Mistral's client (the EU host `runSession` gives) passed to both
 * speech engines, so that neither builds its own on Mistral's default host; preemptive
 * generation off, so the brain is asked once per finished turn; and `record` and captions passed
 * to LiveKit as `runSession` sets them (without `record`, LiveKit falls back to the project's
 * setting and may keep everything).
 */
export function makeParts(room: Room, vad: silero.VAD, libs: Libraries = LIBRARIES): Parts {
  return {
    mistral: (options) => new libs.Mistral(options),
    // No turn detection at Mistral: LiveKit's model decides when the user has finished (below).
    // A short streaming delay: in the first tests, waiting for the final words took 1.3 to 2.5 s.
    stt: (options) =>
      new libs.STT({
        ...options,
        client: options.client as Mistral,
        turnDetection: null,
        targetStreamingDelayMs: STT_STREAMING_DELAY_MS,
      }),
    // HTTP, not the realtime WebSocket: Mistral's zero retention lists `/v1/audio/speech` only.
    tts: (options) =>
      new libs.TTS({
        ...options,
        useRealtime: false,
        client: options.client as Mistral,
      }),
    // A key goes only to its own provider's model, whatever the caller hands over.
    hostedStt: ({ apiKey, ...options }) =>
      apiKey && options.model.startsWith('deepgram/')
        ? new libs.DirectSTT({
            apiKey,
            // `deepgram/nova-3` at the gateway is `nova-3` at Deepgram.
            model: options.model.replace(/^deepgram\//, ''),
            language: options.language,
            baseUrl: DEEPGRAM_EU_URL,
            // Our audio is not kept to train Deepgram's models.
            mipOptOut: true,
          })
        : new libs.HostedSTT({ ...options, baseURL: INFERENCE_URL }),
    hostedTts: ({ apiKey, ...options }) =>
      apiKey && options.model.startsWith('cartesia/')
        ? new libs.DirectTTS({
            apiKey,
            model: options.model.replace(/^cartesia\//, ''),
            voice: options.voice,
            language: options.language,
            baseUrl: CARTESIA_URL,
          })
        : // No fallback to a voice of the gateway's choosing: the engines are closed lists.
          new libs.HostedTTS({
            ...options,
            baseURL: INFERENCE_URL,
            disableSystemDefaultFallback: true,
          }),
    info: (message, fields) => libs.info(message, fields),
    wait: (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000)),
    session: (options) => {
      const session = new libs.AgentSession({
        vad,
        stt: options.stt as mistral.STT,
        tts: options.tts as mistral.TTS,
        llm: options.llm,
        // LiveKit's own end-of-turn model (cloud, with its small local model as fallback), named
        // here rather than left to the library's default, so that it cannot change unseen.
        turnHandling: {
          turnDetection: new libs.TurnDetector({ version: 'v1', baseUrl: INFERENCE_URL }),
          // A pause to find a word is not the end of a question: at LiveKit's 0.5 s, a question
          // was cut in two and sent half-said (the owner's second test, 8 December 2026).
          endpointing: ENDPOINTING,
          preemptiveGeneration: { enabled: false },
        },
      })
      // Each step's delay, in numbers only, to see where a turn's time goes.
      session.on(voice.AgentSessionEventTypes.MetricsCollected, (event) => {
        const line = timing(event.metrics)
        if (line) libs.info('video-assistant: timing', line)
      })
      return {
        start: ({ agent, record, captions }) =>
          session.start({
            agent,
            room,
            record,
            outputOptions: { transcriptionEnabled: captions },
          }),
        say: (text, sayOptions) => session.say(text, sayOptions),
        interrupt: () => {
          // Forced, so even the warning (not interruptible by the user) gives way to the closing line.
          // A session no longer running has nothing to interrupt: LiveKit throws, nothing is lost.
          try {
            session.interrupt({ force: true })
          } catch {}
        },
        raw: session,
      }
    },
    avatar: (options) => {
      const avatar = new libs.AvatarSession(options)
      return {
        start: (raw) => avatar.start(raw as voice.AgentSession, room),
        ready: () => videoFrom(room, avatar.avatarIdentity),
      }
    },
  }
}

/** How long the greeting waits at most for the avatar's video: it is said anyway after that. */
export const AVATAR_VIDEO_TIMEOUT_SECONDS = 15

type VideoRoom = {
  remoteParticipants: Map<string, RemoteParticipant>
  on(
    event: RoomEvent.TrackPublished,
    listener: (p: RemoteTrackPublication, from?: RemoteParticipant) => void,
  ): unknown
  off(
    event: RoomEvent.TrackPublished,
    listener: (p: RemoteTrackPublication, from?: RemoteParticipant) => void,
  ): unknown
}

/** Resolves once `identity` has published a video track (already, or later), or at the time limit. */
export function videoFrom(
  room: VideoRoom,
  identity: string,
  timeoutSeconds = AVATAR_VIDEO_TIMEOUT_SECONDS,
) {
  const isVideo = (p: RemoteTrackPublication) => p.kind === TrackKind.KIND_VIDEO
  const already = room.remoteParticipants.get(identity)
  if (already && [...already.trackPublications.values()].some(isVideo)) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      room.off(RoomEvent.TrackPublished, listener)
      resolve()
    }
    const listener = (publication: RemoteTrackPublication, from?: RemoteParticipant) => {
      if (from?.identity === identity && isVideo(publication)) done()
    }
    const timer = setTimeout(done, timeoutSeconds * 1000)
    room.on(RoomEvent.TrackPublished, listener)
  })
}

type Publisher = {
  publishData(
    data: Uint8Array,
    options: { topic: string; reliable: boolean; destination_identities: string[] },
  ): Promise<void>
}

/**
 * How the session's messages reach the portal: JSON on a reliable data topic, to the user's
 * participant only (not to Runway's avatar, which has no use for them). A failure is logged,
 * never thrown: the countdown is a convenience, the session goes on without it.
 */
export function publisher(
  local: Publisher | undefined,
  to: string,
  warn = (message: string, fields: object) => log().warn(fields, message),
): Job['publish'] {
  return (topic, message) =>
    void local
      ?.publishData(new TextEncoder().encode(JSON.stringify(message)), {
        topic,
        reliable: true,
        destination_identities: [to],
      })
      .catch((error: unknown) => warn('video-assistant: publish failed', { error: String(error) }))
}

/** How long a job waits for its user before it leaves (the owner, 2 December 2026: idle minutes). */
export const PARTICIPANT_WAIT_SECONDS = 60

/** `promise`'s value, or undefined after `seconds`. */
export function withinSeconds<T>(promise: Promise<T>, seconds: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), seconds * 1000)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

/**
 * The room's user, or nobody after `PARTICIPANT_WAIT_SECONDS`: then the job leaves rather than use
 * the plan's agent minutes in an empty room.
 */
export async function userOrLeave<P>(ctx: {
  waitForParticipant(): Promise<P>
  shutdown(reason: string): void
}): Promise<P | undefined> {
  const participant = await withinSeconds(ctx.waitForParticipant(), PARTICIPANT_WAIT_SECONDS)
  if (!participant) ctx.shutdown('no_participant')
  return participant
}

/** The worker LiveKit Cloud runs: one job per video session, wired by `runSession`. */
export default defineAgent({
  prewarm: async (proc) => {
    // Settings checked at start: a misconfigured worker fails before it takes a session.
    readConfig()
    proc.userData.vad = await silero.VAD.load()
  },
  entry: async (ctx: JobContext) => {
    const config = readConfig()
    await ctx.connect()
    const participant = await userOrLeave(ctx)
    if (!participant) return
    await runSession(
      {
        room: ctx.room.name ?? '',
        locale: localeOf(participant.attributes.locale),
        engines: enginesFor(ctx.room.name ?? '', participant.attributes),
        // `core`'s ticket: the dispatch's metadata, which reaches this job only (never the room).
        ticket: ticketOf(ctx.job.metadata),
        shutdown: (reason) => ctx.shutdown(reason),
        onShutdown: (callback) => ctx.addShutdownCallback(callback),
        publish: publisher(ctx.room.localParticipant, participant.identity),
      },
      config,
      makeParts(ctx.room, ctx.proc.userData.vad as silero.VAD),
    )
  },
})

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: AGENT_NAME }))
}

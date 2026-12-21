import { TEST_ROOM_PREFIX } from './brain/choose.js'

/**
 * What the session keeps: nothing. LiveKit Cloud records a session's audio, traces, logs and
 * transcript unless the code says no (`RecordingOptions` of `@livekit/agents` 1.11.0: each
 * defaults to true), so every category is turned off here, and the ADR says how Runway and
 * LiveKit are set for the rest (docs/adr/2026-12-01-video-assistant.md).
 */
export const RECORD = {
  audio: false,
  traces: false,
  logs: false,
  transcript: false,
} as const

/**
 * What a test session may keep, for debugging, when `VIDEO_DEBUG_RECORD=traces` (off by default;
 * the owner's remark of 1 December 2026 on #374: debugging needs traces during the build): traces
 * and logs, redacted (the library drops its `lk.pii.*` attributes, the user's and the assistant's
 * words), never the audio. Turned off, with the project's « Agent observability », before the demo.
 */
export const DEBUG_RECORD = { ...RECORD, traces: true, logs: true, redaction: true } as const

/** Debugging only in a test room: a room `core` opened for a user keeps nothing. */
export const recordFor = (debug: 'off' | 'traces', room: string) =>
  debug === 'traces' && room.startsWith(TEST_ROOM_PREFIX) ? DEBUG_RECORD : RECORD

/**
 * The session's clock: at the end of its time, `onEnd` runs once (the warning and the
 * closing line each have one). Runway's `maxDuration` is the backstop, at the session's end.
 */
export function sessionClock(seconds: number, onEnd: () => void, timers = globalThis) {
  let done = false
  const handle = timers.setTimeout(() => {
    if (done) return
    done = true
    onEnd()
  }, seconds * 1000)
  return {
    stop() {
      done = true
      timers.clearTimeout(handle)
    },
  }
}

/**
 * Runway's own limit: the session's length, which is at most Runway's stated five-minute
 * maximum, so Runway never refuses it; the job ends at it at the latest (`CLOSING_LEAD_SECONDS`).
 */
export const runwayMaxDuration = (seconds: number) => Math.min(seconds, 300)

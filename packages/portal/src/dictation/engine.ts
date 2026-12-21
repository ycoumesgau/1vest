import type { DictationEngine, DictationEvents, DictationFailure } from '@1vest/ui'
import { Phrases } from './phrases'
import { encodeWav } from './wav'

/**
 * The browser engine of the dictation (dictation ADR), of the shape the kit expects (D0 v81 to
 * v91): it opens the microphone, cuts what it hears into phrases, sends each phrase to the
 * portal's own route as it ends, and writes the words in order. Nothing is kept in the browser
 * after a phrase is sent.
 *
 * - While the person speaks, it tells the field a voice is heard, once a second at most: the
 *   field's ten seconds of silence (D0 v81) start again, so a long phrase is not cut.
 * - Stopped by the field, it closes the microphone, sends the phrase under way and gives its
 *   words, then `end` (the kit waits 3 s for them, D0 v91).
 * - At the longest dictation (BO-94, two minutes by default) it stops the same way, by itself.
 * - The microphone refused: `refused`; none, or unplugged: `missing`; a phrase the route
 *   could not transcribe, or the network: `cut`. The words written stay in the field.
 */

/** The microphone, opened: its rate and how to close it. */
export type Capture = { rate: number; close: () => void }

export type EngineParts = {
  /** Opens the microphone; rejects with the browser's error. `lost` is called if it goes away. */
  open: (heard: (samples: Float32Array) => void, lost: () => void) => Promise<Capture>
  /** Sends one phrase, a WAV file; resolves with its words, rejects on any failure. */
  send: (wav: Uint8Array) => Promise<string>
}

const REFUSED = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError']

/** The kit's error for what `getUserMedia` threw. */
export function failureOf(error: unknown): DictationFailure {
  const name = (error as { name?: unknown } | null)?.name
  return typeof name === 'string' && REFUSED.includes(name) ? 'refused' : 'missing'
}

export function startDictation(
  on: DictationEvents,
  parts: EngineParts,
  longestSeconds: number,
): () => void {
  let state: 'opening' | 'listening' | 'finishing' | 'over' = 'opening'
  const over = () => state === 'over'
  let capture: Capture | null = null
  let phrases: Phrases | null = null
  let heardSamples = 0
  // The voice is told to the field once a second at most (only a listening engine hears).
  let voiceToldAt = Number.NEGATIVE_INFINITY
  // The words come back in the order the phrases were said, whatever the order of the answers.
  let order: Promise<void> = Promise.resolve()

  const close = () => {
    capture?.close()
    capture = null
  }
  const fail = (why: DictationFailure) => {
    if (state === 'over') return
    state = 'over'
    close()
    on.failed(why)
  }
  const finish = () => {
    if (state === 'over' || state === 'finishing') return
    state = 'finishing'
    close()
    phrases?.flush()
    void order.then(() => {
      if (state !== 'finishing') return
      state = 'over'
      on.end()
    })
  }
  const send = (samples: Float32Array, rate: number) => {
    const words = parts.send(encodeWav(samples, rate))
    words.catch(() => undefined)
    order = order.then(async () => {
      if (over()) return
      try {
        const text = (await words).trim()
        if (!over() && text) on.words(text)
      } catch {
        fail('cut')
      }
    })
  }
  const heard = (samples: Float32Array) => {
    if (state !== 'listening' || !phrases || !capture) return
    phrases.push(samples)
    heardSamples += samples.length
    if (heardSamples >= longestSeconds * capture.rate) finish()
  }

  parts
    .open(heard, () => fail('missing'))
    .then(
      (opened) => {
        // Stopped while the browser asked for the microphone: it is closed at once.
        if (state !== 'opening') {
          opened.close()
          return
        }
        capture = opened
        phrases = new Phrases(
          opened.rate,
          (samples) => send(samples, opened.rate),
          () => {
            if (heardSamples - voiceToldAt < opened.rate) return
            voiceToldAt = heardSamples
            on.heard()
          },
        )
        state = 'listening'
      },
      (error) => fail(failureOf(error)),
    )
  return finish
}

/** What the browser needs for the dictation; without it, the field shows no working microphone. */
export function canDictate(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.AudioContext === 'function' &&
    typeof window.AudioWorkletNode === 'function'
  )
}

// The capture runs off the main thread: chunks of 2,048 samples posted to the page.
const WORKLET = `class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===2048){this.port.postMessage(this.b.slice(0));this.n=0}}}return true}}registerProcessor('iv-dictation-capture',C)`

/** The browser's microphone, through the Web Audio API. */
export async function openMicrophone(
  heard: (samples: Float32Array) => void,
  lost: () => void,
): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  })
  const context = new AudioContext()
  const stop = () => {
    for (const track of stream.getTracks()) track.stop()
    void context.close().catch(() => undefined)
  }
  try {
    await context.resume()
    const source = context.createMediaStreamSource(stream)
    const mute = context.createGain()
    mute.gain.value = 0
    mute.connect(context.destination)
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    try {
      await context.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    const node = new AudioWorkletNode(context, 'iv-dictation-capture')
    node.port.onmessage = (event: MessageEvent<Float32Array>) => heard(event.data)
    source.connect(node)
    node.connect(mute)
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', lost)
    return { rate: context.sampleRate, close: stop }
  } catch (error) {
    stop()
    throw error
  }
}

/** How long a phrase may take to come back, the route and the provider included. */
export const SEND_TIMEOUT_MS = 25_000

/** Sends a phrase to the portal's route, with the session's cookie; its words, or a rejection. */
export function sendTo(
  url: string,
  timeoutMs = SEND_TIMEOUT_MS,
): (wav: Uint8Array) => Promise<string> {
  return async (wav) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([new Uint8Array(wav)], { type: 'audio/wav' }),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) throw new Error(`dictation ${response.status}`)
    const { text } = (await response.json()) as { text?: unknown }
    return typeof text === 'string' ? text : ''
  }
}

/**
 * The engine a portal gives DictationProvider: undefined where the browser cannot dictate, so
 * that the kit shows no working microphone there.
 */
export function voxtralEngine(options: {
  url: string
  longestSeconds: number
}): DictationEngine | undefined {
  if (!canDictate()) return undefined
  const parts: EngineParts = { open: openMicrophone, send: sendTo(options.url) }
  return (on) => startDictation(on, parts, options.longestSeconds)
}

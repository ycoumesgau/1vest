/**
 * Cuts what the microphone hears into phrases (dictation ADR): a phrase starts at the first
 * frame of voice, with the 300 ms before it, and ends after 700 ms of silence, or at 25 s, below
 * the 30 s the route takes. A phrase with less than 150 ms of voice (a click, a breath) is not
 * sent. Voice is a frame louder than the room, three times its level as measured on the silent
 * frames, and never below a floor. A room louder than the floor from the start (the browser's
 * noise suppression is asked, which prevents most) makes phrases of 25 s, transcribed as they
 * are, until the longest dictation stops it. Each frame of voice is told to `onVoice`: the kit's
 * ten seconds of silence start again while the person speaks.
 */
export const FRAME_MS = 30
export const SILENCE_MS = 700
export const BEFORE_MS = 300
export const AFTER_MS = 200
export const PHRASE_MAX_MS = 25_000
export const VOICE_MIN_MS = 150
export const LEVEL_FLOOR = 0.01

const level = (frame: Float32Array) => {
  let sum = 0
  for (const s of frame) sum += s * s
  return Math.sqrt(sum / frame.length)
}

function joined(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
  let at = 0
  for (const f of frames) {
    out.set(f, at)
    at += f.length
  }
  return out
}

export class Phrases {
  private readonly size: number
  private partial: number[] = []
  private before: Float32Array[] = []
  private frames: Float32Array[] = []
  private voiced = 0
  private quiet = 0
  private room = LEVEL_FLOOR / 3

  constructor(
    rate: number,
    private readonly onPhrase: (samples: Float32Array) => void,
    private readonly onVoice: () => void = () => undefined,
  ) {
    this.size = Math.max(1, Math.round((rate * FRAME_MS) / 1000))
  }

  private count(ms: number) {
    return Math.ceil(ms / FRAME_MS)
  }

  /** Samples from the microphone, in any chunk size. */
  push(chunk: Float32Array) {
    for (const s of chunk) {
      this.partial.push(s)
      if (this.partial.length === this.size) {
        this.frame(Float32Array.from(this.partial))
        this.partial = []
      }
    }
  }

  private frame(frame: Float32Array) {
    const loud = level(frame)
    const voice = loud > Math.max(LEVEL_FLOOR, this.room * 3)
    if (voice) this.onVoice()
    else this.room = this.room * 0.9 + loud * 0.1
    if (this.frames.length === 0) {
      if (voice) {
        this.frames = [...this.before, frame]
        this.before = []
        this.voiced = 1
        this.quiet = 0
      } else {
        this.before.push(frame)
        if (this.before.length > this.count(BEFORE_MS)) this.before.shift()
      }
      return
    }
    this.frames.push(frame)
    if (voice) {
      this.voiced++
      this.quiet = 0
    } else this.quiet++
    if (this.quiet >= this.count(SILENCE_MS)) {
      this.frames.splice(this.frames.length - (this.quiet - this.count(AFTER_MS)))
      this.close()
    } else if (this.frames.length >= this.count(PHRASE_MAX_MS)) this.close()
  }

  private close() {
    const frames = this.frames
    const voiced = this.voiced
    this.frames = []
    this.voiced = 0
    this.quiet = 0
    if (voiced >= this.count(VOICE_MIN_MS)) this.onPhrase(joined(frames))
  }

  /** The end of the dictation: the phrase under way is given, with what is left of its frame. */
  flush() {
    if (this.frames.length > 0 && this.partial.length > 0) {
      this.frames.push(Float32Array.from(this.partial))
    }
    this.partial = []
    if (this.frames.length > 0) this.close()
  }
}

/**
 * The audio a dictation sends (dictation ADR): one phrase as a WAV file, PCM 16 bits, one
 * channel, 16 kHz, at most `PHRASE_SECONDS`. `core` checks it by its header and its size before
 * any call to the provider, and keeps nothing of it.
 */
export const SAMPLE_RATE = 16_000
/** The longest phrase the route takes; the browser cuts a phrase before it (25 s). */
export const PHRASE_SECONDS = 30
const BYTES_PER_SECOND = SAMPLE_RATE * 2
/** The largest body: the header and 30 s of samples, with room for extra chunks. */
export const MAX_BYTES = 44 + PHRASE_SECONDS * BYTES_PER_SECOND + 1024

export type WavCheck =
  | { ok: true; seconds: number }
  | { ok: false; reason: 'empty' | 'format' | 'too_long' }

const ascii = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at] ?? 0, bytes[at + 1] ?? 0, bytes[at + 2] ?? 0, bytes[at + 3] ?? 0)

/** Reads the header of a WAV file and says whether the route takes it, and its duration. */
export function checkWav(bytes: Uint8Array): WavCheck {
  if (bytes.byteLength === 0) return { ok: false, reason: 'empty' }
  if (bytes.byteLength > MAX_BYTES) return { ok: false, reason: 'too_long' }
  if (bytes.byteLength < 44 || ascii(bytes, 0) !== 'RIFF' || ascii(bytes, 8) !== 'WAVE') {
    return { ok: false, reason: 'format' }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 12
  let format = false
  while (at + 8 <= bytes.byteLength) {
    const id = ascii(bytes, at)
    const size = view.getUint32(at + 4, true)
    const body = at + 8
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > bytes.byteLength) return { ok: false, reason: 'format' }
      const pcm = view.getUint16(body, true) === 1
      const mono = view.getUint16(body + 2, true) === 1
      const rate = view.getUint32(body + 4, true) === SAMPLE_RATE
      const bits = view.getUint16(body + 14, true) === 16
      if (!(pcm && mono && rate && bits)) return { ok: false, reason: 'format' }
      format = true
    } else if (id === 'data') {
      // The samples come after the format, and end the file: nothing hides after them.
      if (!format || size === 0 || size % 2 !== 0 || body + size !== bytes.byteLength) {
        return { ok: false, reason: size === 0 ? 'empty' : 'format' }
      }
      const seconds = size / BYTES_PER_SECOND
      return seconds > PHRASE_SECONDS ? { ok: false, reason: 'too_long' } : { ok: true, seconds }
    }
    at = body + size + (size % 2)
  }
  return { ok: false, reason: 'format' }
}

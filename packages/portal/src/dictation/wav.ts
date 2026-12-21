/**
 * One phrase as the route of `core` takes it (dictation ADR): a WAV file, PCM 16 bits, one
 * channel, 16 kHz. The microphone gives 44.1 or 48 kHz: the samples are brought to 16 kHz by
 * averaging each span (or by interpolation from a lower rate), which is enough for speech.
 */
export const RATE = 16_000

export function resample(samples: Float32Array, from: number): Float32Array {
  if (from === RATE) return samples
  const ratio = from / RATE
  const out = new Float32Array(Math.floor(samples.length / ratio))
  for (let i = 0; i < out.length; i++) {
    if (ratio > 1) {
      const start = Math.floor(i * ratio)
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)))
      let sum = 0
      for (let j = start; j < end; j++) sum += samples[j] ?? 0
      out[i] = sum / (end - start)
    } else {
      const at = i * ratio
      const low = Math.floor(at)
      const next = samples[Math.min(low + 1, samples.length - 1)] ?? 0
      out[i] = (samples[low] ?? 0) + (next - (samples[low] ?? 0)) * (at - low)
    }
  }
  return out
}

/** The phrase's samples (-1 to 1, at `rate`) as a WAV file at 16 kHz. */
export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const pcm = resample(samples, rate)
  const size = pcm.length * 2
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i)
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + size, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, size, true)
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i] ?? 0))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return bytes
}

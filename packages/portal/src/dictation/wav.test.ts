import { describe, expect, it } from 'vitest'
import { tone } from './testing'
import { encodeWav, RATE, resample } from './wav'

const ascii = (b: Uint8Array, at: number) => String.fromCharCode(...b.slice(at, at + 4))

describe('a phrase as a WAV file', () => {
  it('is PCM 16 bits, mono, 16 kHz, whatever the rate of the microphone', () => {
    for (const rate of [48_000, 44_100, 16_000, 8_000]) {
      const wav = encodeWav(tone(1, rate), rate)
      const view = new DataView(wav.buffer)
      expect([ascii(wav, 0), ascii(wav, 8), ascii(wav, 12), ascii(wav, 36)]).toEqual([
        'RIFF',
        'WAVE',
        'fmt ',
        'data',
      ])
      expect(view.getUint16(20, true)).toBe(1)
      expect(view.getUint16(22, true)).toBe(1)
      expect(view.getUint32(24, true)).toBe(RATE)
      expect(view.getUint16(34, true)).toBe(16)
      const size = view.getUint32(40, true)
      expect(wav.length).toBe(44 + size)
      expect(Math.abs(size / 2 - RATE), String(rate)).toBeLessThanOrEqual(1)
    }
  })

  it('keeps the sound: a tone at 220 Hz is still one after resampling', () => {
    const out = resample(tone(1, 48_000), 48_000)
    let crossings = 0
    for (let i = 1; i < out.length; i++)
      if ((out[i - 1] ?? 0) < 0 && (out[i] ?? 0) >= 0) crossings++
    expect(Math.abs(crossings - 220)).toBeLessThanOrEqual(2)
  })

  it('clips what is louder than full scale', () => {
    const wav = encodeWav(Float32Array.from([2, -2, 0]), RATE)
    const view = new DataView(wav.buffer)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([
      32767, -32768, 0,
    ])
  })
})

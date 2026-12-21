import { describe, expect, it } from 'vitest'
import { wavOf } from './testing'
import { checkWav, MAX_BYTES, PHRASE_SECONDS } from './wav'

describe('the audio of a phrase', () => {
  it('takes PCM 16 bits, mono, 16 kHz, and gives its duration', () => {
    expect(checkWav(wavOf(2.5))).toEqual({ ok: true, seconds: 2.5 })
    expect(checkWav(wavOf(PHRASE_SECONDS))).toEqual({ ok: true, seconds: PHRASE_SECONDS })
  })

  it('refuses any other format', () => {
    for (const format of [{ rate: 44_100 }, { channels: 2 }, { bits: 8 }, { pcm: 3, bits: 16 }]) {
      expect(checkWav(wavOf(1, format)), JSON.stringify(format)).toEqual({
        ok: false,
        reason: 'format',
      })
    }
    const webm = new Uint8Array(100).fill(0x1a)
    expect(checkWav(webm)).toEqual({ ok: false, reason: 'format' })
  })

  it('refuses an empty body, an empty phrase, and one longer than the route takes', () => {
    expect(checkWav(new Uint8Array(0))).toEqual({ ok: false, reason: 'empty' })
    expect(checkWav(wavOf(0))).toEqual({ ok: false, reason: 'empty' })
    expect(checkWav(wavOf(PHRASE_SECONDS + 0.5))).toEqual({ ok: false, reason: 'too_long' })
    expect(checkWav(new Uint8Array(MAX_BYTES + 1))).toEqual({ ok: false, reason: 'too_long' })
  })

  it('refuses a data chunk that does not end the file, or says more than it holds', () => {
    const wav = wavOf(1)
    const longer = new Uint8Array(wav.length + 8)
    longer.set(wav)
    expect(checkWav(longer)).toEqual({ ok: false, reason: 'format' })
    expect(checkWav(wav.slice(0, wav.length - 10))).toEqual({ ok: false, reason: 'format' })
  })

  it('refuses a data chunk with no format chunk before it', () => {
    const wav = wavOf(1)
    // RIFF and WAVE, then the data chunk alone: it ends the file, and says nothing of its format.
    const bare = new Uint8Array(wav.length - 24)
    bare.set(wav.subarray(0, 12))
    bare.set(wav.subarray(36), 12)
    expect(checkWav(bare)).toEqual({ ok: false, reason: 'format' })
    // The format chunk after the data: the data no longer ends the file.
    const after = new Uint8Array(wav.length)
    after.set(wav.subarray(0, 12))
    after.set(wav.subarray(36), 12)
    after.set(wav.subarray(12, 36), wav.length - 24)
    expect(checkWav(after)).toEqual({ ok: false, reason: 'format' })
  })
})

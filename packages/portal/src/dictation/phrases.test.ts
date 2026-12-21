import { describe, expect, it } from 'vitest'
import { BEFORE_MS, PHRASE_MAX_MS, Phrases } from './phrases'
import { feed, RATE_48K, sequence, silence, tone } from './testing'

function cut(samples: Float32Array, flush = true) {
  const phrases: Float32Array[] = []
  const p = new Phrases(RATE_48K, (s) => phrases.push(s))
  feed((c) => p.push(c), samples)
  if (flush) p.flush()
  return phrases.map((s) => s.length / RATE_48K)
}

describe('phrases', () => {
  it('cuts at a silence, each phrase with the moment before its first word', () => {
    const seconds = cut(sequence(silence(1), tone(1.2), silence(1.5), tone(0.8), silence(1)))
    expect(seconds).toHaveLength(2)
    // The voice, the 300 ms before it and 200 ms after it, within a frame.
    expect(Math.abs((seconds[0] ?? 0) - (1.2 + BEFORE_MS / 1000 + 0.2))).toBeLessThan(0.07)
    expect(Math.abs((seconds[1] ?? 0) - (0.8 + BEFORE_MS / 1000 + 0.2))).toBeLessThan(0.07)
  })

  it('tells each frame of voice, and none of silence', () => {
    let voiced = 0
    const p = new Phrases(
      RATE_48K,
      () => undefined,
      () => voiced++,
    )
    feed((c) => p.push(c), silence(2))
    expect(voiced).toBe(0)
    feed((c) => p.push(c), tone(0.9))
    expect(Math.abs(voiced - 30)).toBeLessThanOrEqual(1)
  })

  it('keeps a short pause inside a phrase', () => {
    expect(cut(sequence(tone(1), silence(0.4), tone(1), silence(1)))).toHaveLength(1)
  })

  it('sends nothing for silence, or for a click', () => {
    expect(cut(silence(5))).toEqual([])
    expect(cut(sequence(silence(1), tone(0.06), silence(2)))).toEqual([])
  })

  it('cuts a phrase that runs on at 25 s, under what the route takes', () => {
    const seconds = cut(tone(40))
    expect(seconds.length).toBe(2)
    // Under the 30 s of core's route (apps/core/src/dictation/wav.ts), a frame's margin included.
    expect(PHRASE_MAX_MS).toBeLessThanOrEqual(29_000)
    expect(seconds.every((s) => s <= PHRASE_MAX_MS / 1000 + 0.03)).toBe(true)
    expect(Math.abs(seconds.reduce((a, b) => a + b, 0) - 40)).toBeLessThan(0.1)
  })

  it('gives the phrase under way when the dictation ends, its last samples included', () => {
    expect(cut(sequence(silence(0.5), tone(1)), false)).toEqual([])
    const seconds = cut(sequence(silence(0.5), tone(1.01)))
    expect(seconds).toHaveLength(1)
    expect(Math.abs((seconds[0] ?? 0) - (1.01 + BEFORE_MS / 1000))).toBeLessThan(0.035)
  })
})

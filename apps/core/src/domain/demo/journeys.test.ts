import { keys } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { JOURNEYS } from './journeys'

/** Each journey of the catalogue has its card's texts (`packages/i18n`, `demo.journey.*`). */
describe('the catalogue’s texts', () => {
  it('has a title and a starter for each journey, and a label for each of several entries', () => {
    const has = new Set<string>(keys)
    const missing = JOURNEYS.flatMap((j) => [
      ...[`demo.journey.${j.id}.title`, `demo.journey.${j.id}.who`].filter((k) => !has.has(k)),
      ...(j.entries.length > 1
        ? [
            `demo.journey.${j.id}.entries`,
            ...j.entries.map((e) => `demo.journey.${j.id}.entry.${e.id}`),
          ].filter((k) => !has.has(k))
        : []),
    ])
    expect(missing).toEqual([])
  })
})

/**
 * The owner, 8 December 2026: a journey starts at its first step, never further on. Several
 * entries are points of view or sides to start from (X2, X6, J5), each at step 1.
 */
describe('the entries of a journey', () => {
  it('starts every entry at step 1', () => {
    const later = JOURNEYS.flatMap((j) =>
      j.entries.filter((e) => e.step !== 1).map((e) => `${j.id}:${e.id}@${e.step}`),
    )
    expect(later).toEqual([])
  })

  it('keeps no label for an entry no journey has', () => {
    const has = new Set(JOURNEYS.flatMap((j) => j.entries.map((e) => `${j.id}.entry.${e.id}`)))
    const several = new Set(JOURNEYS.filter((j) => j.entries.length > 1).map((j) => j.id))
    const stale = keys.filter((k) => {
      const m = /^demo\.journey\.([A-Z0-9]+)\.(entry\.[a-z_]+|entries)$/.exec(k)
      if (!m) return false
      return m[2] === 'entries' ? !several.has(m[1] ?? '') : !has.has(`${m[1]}.${m[2]}`)
    })
    expect(stale).toEqual([])
  })
})

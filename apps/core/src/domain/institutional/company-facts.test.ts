import { describe, expect, it } from 'vitest'
import { beforeFrom, facts } from './company-review'

// The profile's line of a company (D1 (suite) v70 1 a to 2 a), from the sections of its review.
const at = (d: string) => new Date(`2026-12-${d}T09:00:00Z`)
const julien = { userId: 'u-j', name: 'Julien Abadie' }
const base = { state: 'to_confirm' as const, corrected: null, answer: null, onevest: null }

describe('facts of a company’s sections, for the profile', () => {
  it('counts the blocks corrected to confirm again, and names the latest correction', () => {
    const f = facts([
      { ...base, corrected: { at: at('14'), by: julien } },
      { ...base, corrected: { at: at('16'), by: { userId: 'u-n', name: 'Nadia Ferrand' } } },
      { ...base, state: 'confirmed', corrected: { at: at('17'), by: julien } },
    ])
    expect(f.corrected).toEqual({ by: 'Nadia Ferrand', at: at('16'), blocks: 2 })
    expect(f.answered).toBe(null)
  })

  it('tells an answer without a change apart, the adviser’s or 1vest’s', () => {
    const adviser = facts([{ ...base, answer: { text: 'Exact.', at: at('16'), by: julien } }])
    expect(adviser.answered).toEqual({
      by: 'Julien Abadie',
      at: at('16'),
      blocks: 1,
      onevest: false,
    })
    expect(adviser.corrected).toBe(null)
    const onevest = facts([
      { ...base, onevest: { outcome: 'retained', text: 'Inscrit au registre.', at: at('17') } },
    ])
    expect(onevest.answered?.onevest).toBe(true)
    // 1vest's correction is a correction, not an answer.
    const fixed = facts([{ ...base, onevest: { outcome: 'corrected', text: null, at: at('17') } }])
    expect([fixed.corrected?.blocks, fixed.answered]).toEqual([1, null])
  })

  it('counts the values in 1vest’s check', () => {
    expect(facts([{ ...base, state: 'checking' }, base]).checking).toBe(1)
  })
})

describe('where a section’s « Avant » stands', () => {
  const report = { field: 'seat', text: 't', at: at('15'), documentId: null }
  const none = { corrected: null, onevest: null, report: null, changedAt: null }

  it('at his report, for a correction by the adviser or by 1vest (v70 2 a)', () => {
    expect(beforeFrom({ ...none, report, corrected: { at: at('16'), by: julien } }, null)).toEqual({
      at: at('15'),
      approved: false,
    })
    expect(
      beforeFrom(
        { ...none, report, onevest: { outcome: 'corrected', text: null, at: at('16') } },
        null,
      ),
    ).toEqual({ at: at('15'), approved: false })
  })

  it('none for an answer kept as it was; at the update’s opening for its change', () => {
    expect(
      beforeFrom(
        { ...none, report, onevest: { outcome: 'retained', text: null, at: at('16') } },
        null,
      ),
    ).toBeNull()
    expect(beforeFrom({ ...none, changedAt: at('02') }, at('01'))).toEqual({
      at: at('01'),
      approved: true,
    })
  })
})

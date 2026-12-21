import { describe, expect, it } from 'vitest'
import {
  type Answers,
  assess,
  invalidAnswers,
  KEY,
  missedQuestions,
  NOTHING_PUBLISHED,
  type Profile,
  type Regime,
  sustainabilityGaps,
} from './appropriateness'

/** The appropriateness test and the ELTIF's suitability (foundations 8.3; investor PRD INV-46). */
const GOOD: Answers = {
  ...KEY.closed_ended,
  E1: ['shares'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
}
const base: { profile: Profile; regime: Regime; attempt: number; fundDistributes: boolean } = {
  profile: 'closed_ended',
  regime: 'appropriateness',
  attempt: 1,
  fundDistributes: false,
}
const run = (a: Partial<Answers>, more: Partial<typeof base> = {}) =>
  assess({ ...base, ...more, answers: { ...GOOD, ...a } })

describe('the appropriateness test', () => {
  it('asks E3, in D1 v203’s bands, only of someone with unlisted investments', () => {
    expect(invalidAnswers({ ...GOOD, E2: '0', E3: undefined })).toEqual({})
    expect(invalidAnswers({ ...GOOD, E2: '1_2', E3: undefined })).toEqual({ E3: 'required' })
    for (const band of ['under_5k', '5k_20k', '20k_50k', 'over_50k']) {
      expect(invalidAnswers({ ...GOOD, E3: band }), band).toEqual({})
    }
    expect(invalidAnswers({ ...GOOD, E3: '10k_50k' })).toEqual({ E3: 'required' })
  })

  it('names the knowledge questions missed, by code', () => {
    expect(missedQuestions(GOOD, 'closed_ended')).toEqual([])
    expect(missedQuestions({ ...GOOD, K1: 'a', K5: 'dont_know' }, 'closed_ended')).toEqual([
      'K1',
      'K5',
    ])
    // The same answers read against the other profile's K1 and K5.
    expect(missedQuestions(GOOD, 'evergreen')).toEqual(['K1', 'K5'])
  })

  it('names every missing or unknown answer', () => {
    expect(invalidAnswers(GOOD)).toEqual({})
    expect(invalidAnswers({ ...GOOD, K1: 'z', E1: [], O2: undefined })).toEqual({
      K1: 'required',
      E1: 'required',
      O2: 'required',
    })
  })

  it('scores knowledge against the key of the fund’s profile', () => {
    expect(run({}).score).toBe(5)
    expect(run({}, { profile: 'evergreen' }).score).toBe(3)
    expect(run({ ...KEY.evergreen }, { profile: 'evergreen' }).score).toBe(5)
  })

  it('passes at four with experience, warns at three or without experience, blocks at two', () => {
    expect(run({ K1: 'dont_know' }).result).toBe('appropriate')
    const three = run({ K1: 'a', K2: 'a' })
    expect([three.result, three.reasons.includes('knowledge_partial')]).toEqual(['warning', true])
    const novice = run({ E1: ['none'], E2: '0', E4: 'no' })
    expect([novice.result, novice.reasons.includes('no_experience')]).toEqual(['warning', true])
    const low = run({ K1: 'a', K2: 'a', K3: 'b' })
    expect([low.result, low.reasons.includes('final')]).toEqual(['blocked', false])
    expect(run({ K1: 'a', K2: 'a', K3: 'b' }, { attempt: 2 }).reasons.includes('final')).toBe(true)
  })

  it('flags the inconsistent answers', () => {
    expect(run({ E1: ['none'], E2: '3_5' }).reasons.includes('e1_none_e2_some')).toBe(true)
    expect(run({ O1: 'not_sure' }).reasons.includes('cannot_stay_invested')).toBe(true)
    expect(run({ O3: 'regular_income' }).reasons.includes('fund_does_not_distribute')).toBe(true)
    expect(
      run({ O3: 'regular_income' }, { fundDistributes: true }).reasons.includes(
        'fund_does_not_distribute',
      ),
    ).toBe(false)
  })

  it('for an ELTIF, says not suitable instead of blocking, and never closes the door', () => {
    const eltif = { regime: 'eltif_suitability' as const }
    expect(run({}, eltif).result).toBe('appropriate')
    const none = run({ O2: 'none' }, eltif)
    expect([none.result, none.reasons.includes('no_loss_bearable')]).toEqual(['warning', true])
    expect(run({ K1: 'a', K2: 'a', K3: 'b' }, eltif).result).toBe('warning')
  })

  it('alerts in writing on an ELTIF of more than ten years, and refuses below the house score', () => {
    const eltif = { regime: 'eltif_suitability' as Regime }
    const long = assess({ ...base, ...eltif, answers: GOOD, lifeYears: 12 })
    expect(long.reasons.includes('life_over_ten_years')).toBe(true)
    expect(assess({ ...base, ...eltif, answers: GOOD, lifeYears: 10 }).reasons).toEqual([])
    const weak = { ...GOOD, K1: 'a', K2: 'a' }
    expect(assess({ ...base, ...eltif, answers: weak }).result).toBe('warning')
    const refused = assess({ ...base, ...eltif, answers: weak, refuseBelow: 4 })
    expect([refused.result, refused.reasons.includes('house_refusal')]).toEqual(['blocked', true])
    expect(assess({ ...base, ...eltif, answers: GOOD, refuseBelow: 4 }).result).toBe('appropriate')
  })
})

describe('sustainability gaps (#35)', () => {
  const wants: Answers = {
    S1: 'yes',
    S2: ['taxonomy', 'sfdr', 'pai'],
    S2_taxonomy: '5',
    S2_sfdr: '10',
    S2_pai: ['climate'],
  }
  it('counts a criterion the fund does not publish, or publishes below her share, as a gap', () => {
    expect(sustainabilityGaps(wants, NOTHING_PUBLISHED)).toEqual(['taxonomy', 'sfdr', 'pai'])
    const held = { taxonomy: 5, sfdr: 9, pai: true, publishedOn: '2026-01-01' }
    expect(sustainabilityGaps(wants, held)).toEqual(['sfdr'])
    expect(sustainabilityGaps(wants, { ...held, sfdr: 20 })).toEqual([])
    expect(sustainabilityGaps({ S1: 'no' }, NOTHING_PUBLISHED)).toEqual([])
  })
})

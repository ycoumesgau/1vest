import { describe, expect, it } from 'vitest'
import { callShares, namesOf } from './call-share'
import type { PreviewLine } from './events'

// A call's shares against what is already called (D3 v153 `BO-82-echeance-etats` 1).
const line = (committed: number, before: number, amount: number): PreviewLine => ({
  holderId: `h-${committed}`,
  holderName: '',
  shareClassId: null,
  origin: null,
  unitsScaled: null,
  unitDecimals: null,
  commitmentId: `c-${committed}`,
  commitmentAmount: committed,
  calledBefore: before,
  amount,
  adviser: null,
  firm: null,
  group: null,
})

describe('callShares', () => {
  it('reads the whole as one share, and each commitment for the most and the least', () => {
    // 1 000 at 40 % called, 3 000 at 50 %: 47,5 % called before; 20 % more of each.
    const s = callShares([line(1_000, 400, 200), line(3_000, 1_500, 600)])
    expect(s).toEqual({ committed: 4_000, before: 4_750, after: 6_750, reach: 7_000, left: 5_000 })
  })
  it('rounds what is left down, never up', () => {
    expect(callShares([line(3_000, 1_003, 0)]).left).toBe(6_656)
  })
  it('rounds the most reached up: a call the server refuses never reads « 100 % »', () => {
    // 100 000,01 €, half called, half again: one cent over the commitment.
    expect(callShares([line(10_000_001, 5_000_001, 5_000_001)]).reach).toBe(10_001)
  })
  it('without a commitment, nothing', () => {
    expect(callShares([])).toEqual({ committed: 0, before: 0, after: 0, reach: 0, left: 0 })
  })
})

describe('namesOf', () => {
  it('« A, B et C »', () => {
    expect(namesOf(['A', 'B', 'C'], 'fr')).toBe('A, B et C')
    expect(namesOf(['A', 'B'], 'en')).toBe('A and B')
  })
})

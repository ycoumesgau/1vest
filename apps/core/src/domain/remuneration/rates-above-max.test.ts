import { describe, expect, it } from 'vitest'
import { type FirmRate, ratesAboveMax } from './compute'

/** BO-84's anomaly « taux au-dessus du maximum », which no seeded row can reach (#438). */
const rule = {
  shareClassId: 'c',
  unit: 'pct_of_fee' as const,
  maxBp: 5000,
  pureRegisteredBp: null,
  feeBp: 180,
}
const Q3 = { start: '2026-07-01', end: '2026-09-30' }
const rate = (over: Partial<FirmRate>): FirmRate => ({
  adviserFirmId: 'f',
  shareClassId: 'c',
  rateBp: 91,
  startsOn: '2026-01-01',
  endsOn: null,
  ...over,
})

describe('ratesAboveMax', () => {
  it('names a rate above its class’s cap in force during the period, and no other', () => {
    // VCE 3 A: 50 % of a 1,80 % fee, so 90 bp at most.
    expect(ratesAboveMax([rate({})], [rule], Q3)).toEqual([{ ...rate({}), capBp: 90 }])
    expect(ratesAboveMax([rate({ rateBp: 90 })], [rule], Q3)).toEqual([])
    // Out of the period, either side; a class with no rule.
    expect(ratesAboveMax([rate({ startsOn: '2026-10-01' })], [rule], Q3)).toEqual([])
    expect(ratesAboveMax([rate({ endsOn: '2026-06-30' })], [rule], Q3)).toEqual([])
    expect(ratesAboveMax([rate({ shareClassId: 'other' })], [rule], Q3)).toEqual([])
    // The pure registered cap, when the rules set one, wins over the general one.
    expect(
      ratesAboveMax([rate({ rateBp: 70 })], [{ ...rule, pureRegisteredBp: 3600 }], Q3),
    ).toEqual([{ ...rate({ rateBp: 70 }), capBp: 64 }])
  })
})

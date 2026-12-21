import { describe, expect, it } from 'vitest'
import { amountRefusal } from '../funds/eligibility'
import { limitsOf } from './amount-limits'

/**
 * #897: the least and most amounts said before the entry are those `amountRefusal` holds, on
 * each basis (D2 v170 PAR-31-minimum 3 a to 3 f, D2 v186 PAR-31-plafond 5 a to 5 d).
 */
const NONE = { inClass: false, inFund: false, subscribedInFund: 0, pendingInFund: 0 }
const base = {
  minimum: 2_000_000,
  minimumUnits: null,
  minimumBasis: 'initial',
  maximum: null,
  floor: 0,
  held: NONE,
  waived: false,
  noDistributionFee: false,
}

/** The bounds agree with the refusal: `least` taken, a cent under refused; `most` likewise. */
function agrees(input: Parameters<typeof limitsOf>[0]) {
  const l = limitsOf(input)
  const cls = {
    minimumAmount: input.minimum,
    minimumBasis: input.minimumBasis,
    maximumAmount: input.maximum,
    conditionsWaivedFor: input.waived ? ['aif'] : [],
  }
  const kinds = input.waived ? ['aif'] : []
  const refused = (amount: number) => amountRefusal(amount, cls, input.floor, input.held, kinds)
  if (l.least !== null && l.least > 1) {
    expect(refused(l.least - 1) !== null).toBe(true)
    if (l.most === null || l.least <= l.most) expect(refused(l.least)).toBe(null)
  }
  if (l.most !== null && l.most > 0) {
    expect(refused(l.most + 1)).toBe('above_maximum')
    if (l.least !== null && l.least <= l.most) expect(refused(l.most)).toBe(null)
  }
  return l
}

describe('limitsOf, before the entry (#897)', () => {
  it('3 a, 3 b: a first subscription of the class, then none', () => {
    expect(agrees(base).least).toBe(2_000_000)
    expect(agrees({ ...base, held: { ...NONE, inClass: true, inFund: true } }).least).toBe(0)
  })

  it('3 c to 3 e: on the total, what is left to reach, then nothing', () => {
    const cumulated = { ...base, minimumBasis: 'cumulated' }
    expect(agrees({ ...cumulated, held: { ...NONE, subscribedInFund: 1_200_000 } }).least).toBe(
      800_000,
    )
    expect(agrees({ ...cumulated, held: { ...NONE, subscribedInFund: 2_500_000 } }).least).toBe(0)
  })

  it('3 f: the fund’s floor on a first subscription in it, before the class’s minimum', () => {
    expect(agrees({ ...base, floor: 10_000_000 }).least).toBe(10_000_000)
    expect(agrees({ ...base, floor: 10_000_000, held: { ...NONE, inFund: true } }).floor).toBe(0)
  })

  it('3 g: a minimum in units with no NAV is unknown', () => {
    expect(limitsOf({ ...base, minimum: null, minimumUnits: 10 }).least).toBe(null)
  })

  it('5 a to 5 d: the maximum on the total, with the orders signed', () => {
    const eso = {
      ...base,
      minimum: 1_000_000,
      minimumBasis: 'cumulated',
      maximum: 24_999_900,
    }
    expect(agrees(eso).most).toBe(24_999_900)
    expect(
      agrees({ ...eso, held: { ...NONE, inFund: true, subscribedInFund: 18_000_000 } }).most,
    ).toBe(6_999_900)
    expect(
      agrees({
        ...eso,
        held: { ...NONE, inFund: true, subscribedInFund: 18_000_000, pendingInFund: 6_999_900 },
      }).most,
    ).toBe(0)
  })

  it('waives the minimum, never the floor, for a holder the rules open the class to', () => {
    expect(agrees({ ...base, waived: true }).least).toBe(0)
    expect(agrees({ ...base, waived: true, floor: 10_000_000 }).least).toBe(10_000_000)
  })
})

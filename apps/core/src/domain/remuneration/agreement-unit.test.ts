import { describe, expect, it } from 'vitest'
import { navBpOf } from './agreement-version'

const share = (feeBp: number) => ({ feeBp, unit: 'pct_of_fee', maxBp: 5000 })

describe('navBpOf: a retrocession stored in basis points of the NAV (the owner, 7 December 2026)', () => {
  it('converts a share of the fee to the nearest basis point', () => {
    expect(navBpOf(4800, share(180))).toBe(86)
    expect(navBpOf(4500, share(180))).toBe(81)
    // Rounded, never cut: 85,5 bp is 86, and 77,99 bp is 78.
    expect(navBpOf(4750, share(180))).toBe(86)
    expect(navBpOf(4333, share(180))).toBe(78)
  })

  it('never stores a rate at the maximum above the cap the run checks (rounded down)', () => {
    // 50 % of 1,85 % is 92,5 bp: the cap of `ruleCapBp` and migration 0026's trigger is 92.
    expect(navBpOf(5000, share(185))).toBe(92)
  })

  it('keeps a rate already of the NAV', () => {
    expect(navBpOf(80, { feeBp: 250, unit: 'pct_of_nav', maxBp: 100 })).toBe(80)
  })
})

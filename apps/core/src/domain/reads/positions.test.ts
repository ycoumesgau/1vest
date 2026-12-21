// Foundations 4.4's worked example, on `core`'s figures: 100,000 € paid in (entry fee
// included), 30,000 € received (distributions and a redemption), units worth 105,000 €.
import { describe, expect, it } from 'vitest'
import { figures } from './positions'

describe('the figures of foundations 4.4', () => {
  it('equal the worked example, a redemption received counted as distributed', () => {
    const f = figures({
      invested: 9_700_000,
      entryFees: 300_000,
      distributed: 2_000_000,
      redeemed: 1_000_000,
      value: 10_500_000,
      flows: [],
      today: '2026-12-06',
    })
    expect([f.paidIn, f.gain, f.dpi, f.rvpi, f.multiple]).toEqual([
      10_000_000, 3_500_000, 0.3, 1.05, 1.35,
    ])
  })
})

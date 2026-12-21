import { describe, expect, it } from 'vitest'
import { perUnitCents, perUnitMicro, shareCents } from './service'

/** What a holder pays or receives, in cents, rounded to the nearest cent (half up). */
describe('an entitlement in cents', () => {
  it('reads euros per unit exactly, to six decimals', () => {
    expect(perUnitMicro('1.255')).toBe(1_255_000n)
    expect(perUnitMicro('0.000001')).toBe(1n)
    expect(perUnitMicro('12')).toBe(12_000_000n)
  })

  it('multiplies units by euros per unit, with no float', () => {
    // 126.023 units (three decimals) at 1.255 € = 158.158865 € → 158.16 €.
    expect(perUnitCents(126_023, 3, '1.255')).toBe(15_816)
    // 3 units at 0.005 € = 0.015 € → 0.02 €: half up.
    expect(perUnitCents(3, 0, '0.005')).toBe(2)
    // 1 unit at 0.004 € → 0.00 €: nothing to pay.
    expect(perUnitCents(1, 0, '0.004')).toBe(0)
    // A large holding, beyond a float's exact cents: 9 000 000.123456 units at 999 999.999999 €.
    expect(perUnitCents(9_000_000_123_456, 6, '999999.999999')).toBe(900_000_012_344_700)
  })

  it('takes a share of a commitment in basis points', () => {
    expect(shareCents(1_000_000_000, 1_250)).toBe(125_000_000)
    // 333.33 € at 0.15 %: 33 333 × 15 / 10 000 = 49.9995 cents → 50 cents.
    expect(shareCents(33_333, 15)).toBe(50)
    expect(shareCents(10_000_000, 10_000)).toBe(10_000_000)
  })
})

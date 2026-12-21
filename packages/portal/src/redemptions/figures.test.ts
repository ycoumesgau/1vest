// INV-26's and PAR-21's figures while a request is typed, as `core`'s compute.ts (#439, step 2).
import { describe, expect, it } from 'vitest'
import { amountOf, parseScaled, unitsForAmount } from './figures'

describe('amountOf', () => {
  it('multiplies units by the NAV to the cent, half up', () => {
    expect(amountOf(38_680, 3, '160.000000')).toBe(618_880)
    expect(amountOf(1, 3, '5.000000')).toBe(1)
    expect(amountOf(1, 3, '4.999999')).toBe(0)
    expect(amountOf(1, 0, '158.515')).toBe(15_852)
  })
  it('reads an unreadable NAV as nothing', () => {
    expect(amountOf(1_000, 3, 'abc')).toBe(0)
    expect(amountOf(1_000, 3, '1.1234567')).toBe(0)
  })
})

describe('unitsForAmount', () => {
  // 5 000 € at 158,51 €: 31,5437… units.
  it('rounds the fund’s way', () => {
    expect(unitsForAmount(500_000, 3, '158.510000', 'down', 1e9)).toBe(31_543)
    expect(unitsForAmount(500_000, 3, '158.510000', 'up', 1e9)).toBe(31_544)
    expect(unitsForAmount(500_000, 3, '158.510000', 'nearest', 1e9)).toBe(31_544)
    expect(unitsForAmount(500_000, 0, '158.510000', 'nearest', 1e9)).toBe(32)
    expect(unitsForAmount(500_000, 0, '158.510000', 'down', 1e9)).toBe(31)
  })
  it('keeps an exact amount and never asks more than held', () => {
    expect(unitsForAmount(16_000, 3, '160.000000', 'up', 1e9)).toBe(1_000)
    expect(unitsForAmount(500_000, 3, '158.510000', 'up', 20_000)).toBe(20_000)
  })
  it('gives nothing for no amount or no NAV', () => {
    expect(unitsForAmount(0, 3, '158.510000', 'up', 1e9)).toBe(0)
    expect(unitsForAmount(500_000, 3, '0', 'up', 1e9)).toBe(0)
  })
  // `core`'s own cases (apps/core/src/domain/redemptions/compute.test.ts), so that the units she
  // confirms are the units `core` records.
  it.each([
    [800_000, 3, '158.510000', 'down', 331_000, 50_470],
    [800_000, 0, '166.400000', 'down', 126, 48],
    [800_000, 3, '166.400000', 'up', 126_175, 48_077],
    [800_000, 3, '166.400000', 'nearest', 126_175, 48_077],
    [16_640, 3, '166.400000', 'up', 126_175, 1_000],
    // A tie goes to the lower: 1,00 € at 2,00 € on whole units is half a unit, so none.
    [100, 0, '2.000000', 'nearest', 10, 0],
    [300, 0, '2.000000', 'nearest', 10, 1],
    [99_999_999, 3, '166.400000', 'down', 126_175, 126_175],
    [0, 3, '166.400000', 'down', 126_175, 0],
    [800_000, 3, '0', 'down', 126_175, 0],
  ] as const)(
    'as core: %i cents, %i decimals, NAV %s, %s, %i held → %i',
    (cents, decimals, nav, rounding, held, units) => {
      expect(unitsForAmount(cents, decimals, nav, rounding, held)).toBe(units)
    },
  )
})

describe('parseScaled', () => {
  it('reads French and English writing', () => {
    expect(parseScaled('1 234,5', 3)).toBe(1_234_500)
    expect(parseScaled('50.47', 3)).toBe(50_470)
    expect(parseScaled('12', 0)).toBe(12)
  })
  it('refuses more decimals than the class allows, and what is not a number', () => {
    expect(parseScaled('1,2345', 3)).toBe(null)
    expect(parseScaled('1,5', 0)).toBe(null)
    expect(parseScaled('-3', 3)).toBe(null)
    expect(parseScaled('', 3)).toBe(null)
    expect(parseScaled('99999999999999999', 3)).toBe(null)
  })
})

import { describe, expect, it } from 'vitest'
import { ratio, toMicro, valueAt, yearlyReturnBp } from './returns'

describe('the figures of a holding', () => {
  it('reads a published NAV exactly, in millionths', () => {
    expect(toMicro('158.51')).toBe(158_510_000n)
    expect(toMicro('1000')).toBe(1_000_000_000n)
    expect(toMicro('0.000001')).toBe(1n)
  })

  it('values units at a NAV in cents, rounded half up', () => {
    // PAR-21: 331 units of VCE 3 at 158,51 € are worth 52 466,81 €.
    expect(valueAt(331_000, 3, '158.51')).toBe(5_246_681)
    // 1,005 units at 1 € make 1,005 €: half a cent rounds up to 1,01 €.
    expect(valueAt(1_005, 3, '1.000000')).toBe(101)
    expect(valueAt(1_004, 3, '1.000000')).toBe(100)
    expect(valueAt(0, 3, '158.51')).toBe(0)
  })

  it('gives a multiple to two decimals, and none with nothing paid in', () => {
    expect(ratio(104, 100)).toBe(1.04)
    expect(ratio(2, 3)).toBe(0.67)
    // Half up, in integers: 1 005,00 € back for 1 000,00 € paid in is 1,01x (not 1,00x).
    expect(ratio(100_500, 100_000)).toBe(1.01)
    expect(ratio(101_500, 100_000)).toBe(1.02)
    expect(ratio(100_499, 100_000)).toBe(1)
    expect(ratio(10, 0)).toBeNull()
  })

  it('finds the yearly return of dated flows (XIRR, actual/365)', () => {
    // 100 paid on 1 January 2020, 110 back 366 days later: 1.1^(365/366) − 1 = 9.97 %.
    expect(
      yearlyReturnBp([
        { on: '2020-01-01', amount: -100 },
        { on: '2021-01-01', amount: 110 },
      ]),
    ).toBe(997)
    // Two years at 10 % a year, with a distribution in between.
    expect(
      yearlyReturnBp([
        { on: '2021-01-01', amount: -1000 },
        { on: '2022-01-01', amount: 100 },
        { on: '2023-01-01', amount: 1100 },
      ]),
    ).toBe(1000)
    // A loss.
    expect(
      yearlyReturnBp([
        { on: '2021-01-01', amount: -1000 },
        { on: '2023-01-01', amount: 810 },
      ]),
    ).toBe(-1000)
  })

  it('tells no yearly return under a year, or without money in and out (PAR-25)', () => {
    expect(
      yearlyReturnBp([
        { on: '2026-01-01', amount: -100 },
        { on: '2026-12-31', amount: 120 },
      ]),
    ).toBeNull()
    expect(yearlyReturnBp([{ on: '2020-01-01', amount: -100 }])).toBeNull()
    // Foundations 4.4: twelve months from the first payment to today, though the last NAV is
    // nearer. Paid on 15/10/2025, valued at 30/06/2026: told on 29/11/2026, not on 01/10/2026.
    const halfYearly = [
      { on: '2025-10-15', amount: -100 },
      { on: '2026-06-30', amount: 103 },
    ]
    expect(yearlyReturnBp(halfYearly, '2026-11-29')).not.toBeNull()
    expect(yearlyReturnBp(halfYearly, '2026-10-01')).toBeNull()
    expect(
      yearlyReturnBp([
        { on: '2020-01-01', amount: 100 },
        { on: '2022-01-01', amount: 100 },
      ]),
    ).toBeNull()
  })
})

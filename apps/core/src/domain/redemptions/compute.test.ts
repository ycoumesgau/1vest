import { describe, expect, it } from 'vitest'
import {
  amountOf,
  capCents,
  capRatioBp,
  centralisationFor,
  cutOffAt,
  lastBusinessDay,
  navDateAfter,
  paymentBy,
  periodOf,
  quarterOf,
  servedInPart,
  servedUnits,
  unitsForAmount,
} from './compute'

// The figures of the frames: D1 v236 `Rachat*`, D2 v153 `PAR-21-rachat`, D3 v145 `BO-83-*`.

describe('a redemption by amount, in units', () => {
  it('rounds down to the thousandth on VCE 3, so the amount is the one asked or just under it', () => {
    // D1 `RachatMontant`: 8 000,00 € at 166,40 € → 48,076 parts, 7 999,85 €.
    const units = unitsForAmount(800_000, 3, '166.400000', 'down', 126_175)
    expect([units, amountOf(units, 3, '166.400000')]).toEqual([48_076, 799_985])
    // D2 `PAR-21-rachat`: 8 000,00 € at 158,51 € → 50,470 parts, 8 000,00 € once rounded.
    const advised = unitsForAmount(800_000, 3, '158.510000', 'down', 331_000)
    expect([advised, amountOf(advised, 3, '158.510000')]).toEqual([50_470, 800_000])
  })

  it('rounds down to whole units on a class whose units do not divide', () => {
    // D1 `RachatMontantEntier`: 8 000,00 € at 166,40 € → 48 parts, 7 987,20 €.
    const units = unitsForAmount(800_000, 0, '166.400000', 'down', 126)
    expect([units, amountOf(units, 0, '166.400000')]).toEqual([48, 798_720])
  })

  it('rounds up, or to the nearest, when the rules say so; an exact amount is exact', () => {
    expect(unitsForAmount(800_000, 3, '166.400000', 'up', 126_175)).toBe(48_077)
    // 48,076 → 7 999,8464 € (0,1536 € under); 48,077 → 8 000,0128 € (0,0128 € over).
    expect(unitsForAmount(800_000, 3, '166.400000', 'nearest', 126_175)).toBe(48_077)
    expect(unitsForAmount(16_640, 3, '166.400000', 'up', 126_175)).toBe(1_000)
    // A tie goes to the lower: 1,00 € at 2,00 € on whole units is half a unit, so none.
    expect(unitsForAmount(100, 0, '2.000000', 'nearest', 10)).toBe(0)
  })

  it('serves in part under the cap, or short of what is owed, the fund’s rounding aside', () => {
    const amount = { kind: 'amount', amount: 799_985, unitsScaled: 48_077 } as const
    // Rounded up to 48,077, clipped to her 48,076 that pay 7 999,85 €: paid in full.
    expect(servedInPart(amount, 48_076, 10_000, 3, '166.400000')).toBe(false)
    expect(servedInPart(amount, 48_075, 10_000, 3, '166.400000')).toBe(true)
    expect(servedInPart(amount, 48_076, 9_999, 3, '166.400000')).toBe(true)
    const units = { kind: 'units', amount: null, unitsScaled: 10_000 } as const
    expect(servedInPart(units, 10_000, 10_000, 3, '166.400000')).toBe(false)
    expect(servedInPart(units, 9_999, 10_000, 3, '166.400000')).toBe(true)
  })

  it('redeems every unit for an amount above their value, and nothing for nothing', () => {
    expect(unitsForAmount(99_999_999, 3, '166.400000', 'down', 126_175)).toBe(126_175)
    expect(unitsForAmount(0, 3, '166.400000', 'down', 126_175)).toBe(0)
    expect(unitsForAmount(800_000, 3, '0', 'down', 126_175)).toBe(0)
  })

  it('values units at a NAV to the nearest cent', () => {
    // D1 `Rachat`: 50 parts at 166,40 € = 8 320,00 €; D3: 435,412 parts at 158,51 €.
    expect(amountOf(50_000, 3, '166.400000')).toBe(832_000)
    expect(amountOf(435_412, 3, '158.510000')).toBe(6_901_716)
  })
})

describe('the cap of a quarter', () => {
  it('serves every request at the room left over the amount asked, rounded down', () => {
    // D3 `BO-83-plafond`: 5 % of 3 722 662 000 € = 186 133 100,00 €, 250 999 984,88 € asked.
    const room = capCents(372_266_200_000, 500)
    expect(room).toBe(18_613_310_000)
    const ratio = capRatioBp(room, 25_099_998_488)
    expect(ratio).toBe(7_415)
    // 120 → 88,98; 315,412 → 233,877, each rounded down to the thousandth.
    expect([servedUnits(120_000, ratio), servedUnits(315_412, ratio)]).toEqual([88_980, 233_877])
  })

  it('serves in full when the requests fit, and nothing when no room is left', () => {
    expect(capRatioBp(18_613_310_000, 6_901_716)).toBe(10_000)
    expect(capRatioBp(0, 6_901_716)).toBe(0)
    expect(capRatioBp(-5, 6_901_716)).toBe(0)
    expect(servedUnits(315_412, 10_000)).toBe(315_412)
  })
})

describe('the dates of a redemption', () => {
  it('centralises a month’s requests on the last business day of the next month', () => {
    // D3: received in October 2026 → 30/11/2026 (a Monday); D1: in November 2026 → 31/12/2026.
    expect(centralisationFor('2026-10-15')).toEqual({
      lastDay: '2026-10-31',
      centralisation: '2026-11-30',
    })
    expect(centralisationFor('2026-11-27').centralisation).toBe('2026-12-31')
    // D1 `Rachat`: asked in November 2027 → « Dernier jour pour demander Mardi 30/11/2027 »,
    // centralisation « Vendredi 31/12/2027 ».
    expect(centralisationFor('2027-11-12')).toEqual({
      lastDay: '2027-11-30',
      centralisation: '2027-12-31',
    })
    // A month ending on a weekend: January 2027 ends on a Sunday → Friday 29.
    expect(lastBusinessDay('2027-01-05')).toBe('2027-01-29')
    expect(centralisationFor('2026-12-31').centralisation).toBe('2027-01-29')
  })

  it('takes the requests of the month before the centralisation', () => {
    expect(periodOf('2026-11-30')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(periodOf('2027-01-29')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('pays within a month of the NAV, and counts the cap by calendar quarter', () => {
    // D3 `BO-83-execution`: NAV of 04/12/2026 → « Paiement au plus tard le 04/01/2027 ».
    expect(paymentBy('2026-12-04')).toBe('2027-01-04')
    expect(paymentBy('2027-01-31')).toBe('2027-02-28')
    expect(quarterOf('2026-11-30')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(quarterOf('2027-01-29')).toEqual({ from: '2027-01-01', to: '2027-03-31' })
  })

  it('closes at 5 pm Paris time, in winter and in summer, and executes at the next NAV', () => {
    expect(cutOffAt('2026-11-30').toISOString()).toBe('2026-11-30T16:00:00.000Z')
    expect(cutOffAt('2027-06-30').toISOString()).toBe('2027-06-30T15:00:00.000Z')
    // D3 `BO-83-execution`: centralised on Monday 30/11/2026, NAVs on Fridays → 04/12/2026.
    expect(navDateAfter('2026-11-30', '2026-11-13')).toBe('2026-12-04')
    // A centralisation on a valuation day waits for the next one.
    expect(navDateAfter('2026-12-04', '2026-11-13')).toBe('2026-12-11')
  })
})

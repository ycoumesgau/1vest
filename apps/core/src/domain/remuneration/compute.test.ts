import { describe, expect, it } from 'vitest'
import {
  type ClassRule,
  type Entitlement,
  type FirmRate,
  type Movement,
  retroLines,
  ruleCapBp,
} from './compute'

/**
 * The cases the seed does not reach (open point 24 b, foundations 4.5): direct units beside a
 * firm's, a redemption, two firms on one holding, a rate that changes, a clause that ends, the
 * VFO 3 lock-up and the rules' cap. Rates of 100 bp on 36 500 € make 1 € a day.
 */
const H = 'holder'
const C = 'class'
const F = 'firm'
const G = 'other-firm'
const rule = (over: Partial<ClassRule> = {}): ClassRule => ({
  shareClassId: C,
  base: 'subscriptions_net',
  feeBp: 200,
  unit: 'pct_of_nav',
  maxBp: 100,
  pureRegisteredBp: null,
  validUntil: null,
  lockUpUntil: null,
  unitDecimals: 0,
  retrocessionKind: 'standard',
  ...over,
})
const rate = (over: Partial<FirmRate> = {}): FirmRate => ({
  adviserFirmId: F,
  shareClassId: C,
  rateBp: 100,
  startsOn: '2026-01-01',
  endsOn: null,
  ...over,
})
const own = (units: number, amount: number, startsOn: string, firm = F): Entitlement => ({
  holderId: H,
  shareClassId: C,
  adviserFirmId: firm,
  unitsScaled: units,
  amount,
  startsOn,
  endsOn: null,
})
const move = (
  type: Movement['type'],
  units: number,
  amount: number,
  valueDate: string,
): Movement => ({ holderId: H, shareClassId: C, type, unitsScaled: units, amount, valueDate })
const july = { start: '2026-07-01', end: '2026-07-10' }
const lines = (input: Partial<Parameters<typeof retroLines>[0]>) =>
  retroLines({
    ...july,
    entitlements: [],
    rates: [rate()],
    rules: [rule()],
    movements: [],
    navs: [],
    ...input,
  })

describe('a firm is paid on the units its attributions carry', () => {
  it("leaves the holder's direct units out of the base", () => {
    const [line] = lines({
      entitlements: [own(1_000, 3_650_000, '2026-01-01')],
      // 36 500 € advised, then 36 500 € more subscribed directly.
      movements: [
        move('subscription', 1_000, 3_650_000, '2026-01-01'),
        move('subscription', 1_000, 3_650_000, '2026-02-01'),
      ],
    })
    expect([line?.amount, line?.days, line?.unitsScaled]).toEqual([1_000, 10, 1_000])
  })

  it('takes a redemption from the direct units first, then from the firm pro rata', () => {
    const entitlements = [own(1_000, 3_650_000, '2026-01-01')]
    const bought = [
      move('subscription', 1_000, 3_650_000, '2026-01-01'),
      move('subscription', 500, 1_825_000, '2026-02-01'),
    ]
    // 500 units out: all direct, the firm keeps its 1 000.
    const [kept] = lines({
      entitlements,
      movements: [...bought, move('redemption', 500, 2_000_000, '2026-07-06')],
    })
    expect(kept?.amount).toBe(1_000)
    // 1 000 out on the 6th: 500 of the firm's go, and half their cost, for the last 5 days.
    const [cut] = lines({
      entitlements,
      movements: [...bought, move('redemption', 1_000, 4_000_000, '2026-07-06')],
    })
    expect([cut?.amount, cut?.unitsScaled]).toEqual([500 + 250, 500])
    // #562: 500 out by a request her adviser prepared: the firm's, though she holds 500 direct.
    const [prepared] = lines({
      entitlements,
      movements: [...bought, { ...move('redemption', 500, 2_000_000, '2026-07-06'), byFirm: true }],
    })
    expect([prepared?.amount, prepared?.unitsScaled]).toEqual([500 + 250, 500])
  })

  it('pays two firms on one holding each on its own units', () => {
    const result = lines({
      entitlements: [own(1_000, 3_650_000, '2026-01-01'), own(1_000, 7_300_000, '2026-01-01', G)],
      rates: [rate(), rate({ adviserFirmId: G, rateBp: 50 })],
      movements: [
        move('subscription', 1_000, 3_650_000, '2026-01-01'),
        move('subscription', 1_000, 7_300_000, '2026-01-01'),
      ],
    })
    expect(result.map((l) => [l.adviserFirmId, l.amount])).toEqual([
      [F, 1_000],
      [G, 1_000],
    ])
  })

  it('splits a redemption with no direct units between the firms, pro rata', () => {
    const result = lines({
      entitlements: [own(1_000, 3_650_000, '2026-01-01'), own(1_000, 3_650_000, '2026-01-01', G)],
      rates: [rate(), rate({ adviserFirmId: G })],
      movements: [
        move('subscription', 1_000, 3_650_000, '2026-01-01'),
        move('subscription', 1_000, 3_650_000, '2026-01-01'),
        move('redemption', 1_000, 4_000_000, '2026-06-01'),
      ],
    })
    expect(result.map((l) => [l.adviserFirmId, l.unitsScaled, l.amount])).toEqual([
      [F, 500, 500],
      [G, 500, 500],
    ])
  })

  it('never pays again on units redeemed in full, whatever comes in after', () => {
    const redeemed = [
      move('subscription', 1_000, 3_650_000, '2026-01-01'),
      move('redemption', 1_000, 4_000_000, '2026-03-01'),
    ]
    // The client buys again directly: the firm is paid nothing on them.
    const direct = lines({
      entitlements: [own(1_000, 3_650_000, '2026-01-01')],
      movements: [...redeemed, move('subscription', 1_000, 3_650_000, '2026-04-01')],
    })
    expect(direct).toEqual([])
    // Through another firm: that firm is paid on its own order.
    const other = lines({
      entitlements: [own(1_000, 3_650_000, '2026-01-01'), own(1_000, 3_650_000, '2026-04-01', G)],
      rates: [rate(), rate({ adviserFirmId: G })],
      movements: [...redeemed, move('subscription', 1_000, 3_650_000, '2026-04-01')],
    })
    expect(other.map((l) => [l.adviserFirmId, l.amount])).toEqual([[G, 1_000]])
  })

  it('starts an attribution from its own day, and stops one at its last', () => {
    const [line] = lines({
      entitlements: [
        { ...own(1_000, 3_650_000, '2026-01-01'), endsOn: '2026-07-03' },
        own(1_000, 3_650_000, '2026-07-08'),
      ],
      movements: [
        move('subscription', 1_000, 3_650_000, '2026-01-01'),
        move('subscription', 1_000, 3_650_000, '2026-07-08'),
      ],
    })
    // The 1st to the 3rd, then the 8th to the 10th.
    expect([line?.days, line?.amount]).toEqual([6, 600])
  })
})

describe('the rate is the agreement in force on each day, within the rules', () => {
  const held = {
    entitlements: [own(1_000, 3_650_000, '2026-01-01')],
    movements: [move('subscription', 1_000, 3_650_000, '2026-01-01')],
  }

  it('splits the days where the agreement changes its rate', () => {
    const [line] = lines({
      ...held,
      rates: [rate({ endsOn: '2026-07-05' }), rate({ rateBp: 50, startsOn: '2026-07-06' })],
    })
    expect([line?.days, line?.amount, line?.rateBp]).toEqual([10, 500 + 250, 50])
  })

  it('stops paying after the clause ends', () => {
    const [line] = lines({ ...held, rules: [rule({ validUntil: '2026-07-04' })] })
    expect([line?.days, line?.amount]).toEqual([4, 400])
  })

  it('never pays above the rules, whatever the agreement says', () => {
    // 36 % of a 2,50 % fee: 90 bp, not the agreement's 100.
    const eso = rule({ unit: 'pct_of_fee', feeBp: 250, maxBp: 4_000, pureRegisteredBp: 3_600 })
    expect(ruleCapBp(eso)).toBe(90)
    const [line] = lines({ ...held, rules: [eso] })
    expect([line?.rateBp, line?.amount]).toEqual([90, 900])
  })

  it('pays nothing on a class whose rules set no retrocession, whatever the agreement says', () => {
    // VFC 3 E (#654): only A's distributors are paid (art. 23.4).
    expect(lines({ ...held, rules: [rule({ retrocessionKind: 'none' })] })).toEqual([])
    expect(lines({ ...held, rules: [rule({ retrocessionKind: 'reduced' })] })).toHaveLength(1)
    expect(lines({ ...held, rules: [rule({ retrocessionKind: null })] })).toHaveLength(1)
  })
})

describe('the VFO 3 base', () => {
  const held = {
    entitlements: [own(1_000, 3_650_000, '2026-01-01')],
    movements: [move('subscription', 1_000, 3_650_000, '2026-01-01')],
    // 1 000 units at 18,25 €: half what they cost.
    navs: [{ shareClassId: C, date: '2026-06-30', value: '18.250000' }],
  }

  it('is the subscriptions while the lock-up runs, the lower of the two after it', () => {
    const locked = rule({ base: 'min_subscriptions_nav' })
    expect(lines({ ...held, rules: [locked] })[0]?.amount).toBe(1_000)
    const [after] = lines({
      ...held,
      rules: [rule({ base: 'min_subscriptions_nav', lockUpUntil: '2026-07-05' })],
    })
    expect(after?.amount).toBe(500 + 250)
  })
})

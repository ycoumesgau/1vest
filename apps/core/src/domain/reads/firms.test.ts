import { describe, expect, it } from 'vitest'
import type * as t from '../db/schema'
import { agreementState, rateCheck } from './firms'

type Terms = typeof t.distributionTerms.$inferSelect
const terms = (over: Partial<Terms>): Terms =>
  ({
    id: 'x',
    adviserFirmId: 'f',
    version: 1,
    signedOn: '2026-01-10',
    startsOn: '2026-01-15',
    endsOn: null,
    status: 'in_force',
    model: 'retrocession',
    frequency: 'quarterly',
    minimumAmount: null,
    invoicingMode: 'self_billing',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  }) as Terms
const TODAY = '2026-11-12'

describe('agreementState', () => {
  it('reads the version in force, a suspended one, an ended one and one to come', () => {
    expect(agreementState([terms({})], [], TODAY)).toEqual({
      status: 'in_force',
      since: '2026-01-15',
      endsOn: null,
      version: 1,
    })
    expect(agreementState([terms({ status: 'suspended' })], [], TODAY).status).toBe('suspended')
    expect(agreementState([terms({ status: 'ended', endsOn: '2026-06-30' })], [], TODAY)).toEqual({
      status: 'ended',
      since: '2026-01-15',
      endsOn: '2026-06-30',
      version: 1,
    })
    expect(agreementState([terms({ startsOn: '2027-01-01' })], [], TODAY).status).toBe('upcoming')
    // The version in force wins over a later one ended or a draft.
    expect(
      agreementState([terms({ version: 2, status: 'draft' }), terms({ version: 1 })], [], TODAY)
        .status,
    ).toBe('in_force')
  })

  it('reads a firm without terms from its rates’ rows, and none without either', () => {
    expect(agreementState([], [], TODAY)).toEqual({ status: 'none' })
    expect(
      agreementState(
        [],
        [
          { startsOn: '2025-02-03', endsOn: '2028-02-02' },
          { startsOn: '2024-09-12', endsOn: null },
        ],
        TODAY,
      ),
    ).toEqual({ status: 'in_force', since: '2024-09-12', endsOn: null, version: null })
    expect(agreementState([], [{ startsOn: '2023-07-01', endsOn: '2026-06-30' }], TODAY)).toEqual({
      status: 'ended',
      since: '2023-07-01',
      endsOn: '2026-06-30',
      version: null,
    })
    expect(agreementState([], [{ startsOn: '2027-01-01', endsOn: null }], TODAY).status).toBe(
      'upcoming',
    )
  })
})

describe('rateCheck', () => {
  const rule = {
    feeBp: 180,
    base: 'nav_share' as const,
    unit: 'pct_of_fee' as const,
    maxBp: 5000,
    pureRegistered: false,
    source: 's',
    article: null,
  }
  it('checks a retrocession of the NAV against a share of the fee', () => {
    const at = (retrocessionBp: number) =>
      rateCheck({ entryFeeBp: 400, entryFeeMaxBp: 400, retrocessionBp, rule })
    // 50 % of 1,80 % is 90 bp of the NAV.
    expect([at(81), at(90), at(91)]).toEqual(['below', 'at', 'above'])
  })
  it('reads a maximum of the NAV as such, and floors a share of the fee as the run does', () => {
    const nav = { ...rule, unit: 'pct_of_nav' as const, maxBp: 90 }
    const at = (retrocessionBp: number, r: typeof rule | typeof nav) =>
      rateCheck({ entryFeeBp: null, entryFeeMaxBp: null, retrocessionBp, rule: r })
    expect([at(81, nav), at(90, nav), at(91, nav)]).toEqual(['below', 'at', 'above'])
    // 33,33 % of 2,50 % is 83,325 bp, which the run floors to 83: 83 is at the maximum.
    const odd = { ...rule, feeBp: 250, maxBp: 3333 }
    expect([at(82, odd), at(83, odd), at(84, odd)]).toEqual(['below', 'at', 'above'])
  })
  it('checks an entry fee alone against the published cap, and nothing without a maximum', () => {
    const fee = (entryFeeBp: number | null, entryFeeMaxBp: number | null) =>
      rateCheck({ entryFeeBp, entryFeeMaxBp, retrocessionBp: null, rule: null })
    expect([fee(300, 400), fee(400, 400), fee(450, 400), fee(400, null), fee(null, 400)]).toEqual([
      'below',
      'at',
      'above',
      null,
      null,
    ])
    expect(
      rateCheck({ entryFeeBp: null, entryFeeMaxBp: null, retrocessionBp: 81, rule: null }),
    ).toBe(null)
  })
})

describe('articleOf', () => {
  it('reads the last article a source names', async () => {
    const { articleOf } = await import('./firms')
    expect(articleOf('VCE 3 rules of 20/10/2026, art. 22.1 and 22.4')).toBe('22.4')
    expect(articleOf('VFO 3 rules, art. 22')).toBe('22')
    expect(articleOf('Rules of 2024, articles 6 and 7.2')).toBe('7.2')
    expect(articleOf('Published fact sheet of 2026')).toBe(null)
  })
})

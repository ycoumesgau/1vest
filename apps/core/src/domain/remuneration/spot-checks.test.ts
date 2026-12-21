import { describe, expect, it } from 'vitest'
import { parameterCheck } from '../parameters/service'
import { SPOT_CHECK_DEFAULT, SPOT_CHECK_PARAMETER } from './spot-checks'

// BO-94 « Rémunération », « Contrôle par sondage de l'attestation annuelle » (D3 v202).
describe('the spot check settings', () => {
  const check = parameterCheck(SPOT_CHECK_PARAMETER)
  const with_ = (over: Record<string, unknown>) => check?.({ ...SPOT_CHECK_DEFAULT, ...over })

  it('takes the house’s values, and each field at its bounds', () => {
    expect(check?.(SPOT_CHECK_DEFAULT)).toBeNull()
    expect(with_({ draw: 1 })).toBeNull()
    expect(with_({ draw: 50 })).toBeNull()
    expect(with_({ defaultDays: 1, horizonDays: 1 })).toBeNull()
    expect(with_({ horizonDays: 365 })).toBeNull()
  })

  it('refuses a field out of its bounds or not whole, and names it', () => {
    for (const wrong of [0, 51, 2.5, '3', null])
      expect(with_({ draw: wrong })).toEqual({ draw: 'whole_1_to_50' })
    for (const wrong of [0, 366, 1.5])
      expect(with_({ defaultDays: wrong, horizonDays: 365 })).toEqual({
        defaultDays: 'whole_1_to_365',
      })
    expect(with_({ horizonDays: 366 })).toEqual({ horizonDays: 'whole_1_to_365' })
    expect(check?.(3)).toEqual({ value: 'draw_default_horizon' })
  })

  it('holds the latest date to at least the proposed one (« Au moins la date proposée »)', () => {
    expect(with_({ defaultDays: 30, horizonDays: 29 })).toEqual({ horizonDays: 'at_least_default' })
    expect(with_({ defaultDays: 30, horizonDays: 30 })).toBeNull()
  })
})

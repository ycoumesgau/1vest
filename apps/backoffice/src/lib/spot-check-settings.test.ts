import { describe, expect, it } from 'vitest'
import { readSpotSettings, spotChange, spotChanges, spotSettingsOf } from './spot-check-settings'

const typed = (v: Record<string, string>) => (name: string) => v[name] ?? ''

describe('BO-94 « Contrôle par sondage » (D3 v202)', () => {
  it('reads the three fields, each in its bounds', () => {
    expect(readSpotSettings(typed({ draw: '3', defaultDays: ' 14 ', horizonDays: '60' }))).toEqual({
      value: { draw: 3, defaultDays: 14, horizonDays: 60 },
    })
    expect(readSpotSettings(typed({ draw: '51', defaultDays: '0', horizonDays: '2,5' }))).toEqual({
      errors: {
        draw: 'whole_1_to_50',
        defaultDays: 'whole_1_to_365',
        horizonDays: 'whole_1_to_365',
      },
    })
  })

  it('holds the latest date to at least the proposed one', () => {
    expect(readSpotSettings(typed({ draw: '3', defaultDays: '30', horizonDays: '29' }))).toEqual({
      errors: { horizonDays: 'at_least_default' },
    })
    expect(
      'value' in readSpotSettings(typed({ draw: '3', defaultDays: '30', horizonDays: '30' })),
    ).toBe(true)
  })

  it('counts the fields typed otherwise, and shows only a value it can read', () => {
    const held = { draw: 3, defaultDays: 14, horizonDays: 60 }
    expect(spotChanges(held, typed({ draw: '3', defaultDays: '14', horizonDays: '60' }))).toBe(0)
    expect(spotChanges(held, typed({ draw: '4', defaultDays: '14', horizonDays: '61' }))).toBe(2)
    expect(spotSettingsOf({ draw: 0, defaultDays: 14, horizonDays: 60 })).toBeNull()
    expect(spotSettingsOf(null)).toBeNull()
  })

  it('names the latest change in « Derniers changements »', () => {
    const by = { id: 'u', name: 'Camille Roux' }
    const change = spotChange([
      {
        before: null,
        after: { draw: 3, defaultDays: 14, horizonDays: 60 },
        by: null,
        at: '2026-12-01T00:00:00Z',
      },
      {
        before: null,
        after: { draw: 4, defaultDays: 10, horizonDays: 30 },
        by,
        at: '2026-12-05T09:00:00Z',
      },
    ])
    expect(change).toEqual({
      value: { draw: 4, defaultDays: 10, horizonDays: 30 },
      at: '2026-12-05T09:00:00Z',
      by,
    })
    expect(spotChange([])).toBeNull()
  })
})

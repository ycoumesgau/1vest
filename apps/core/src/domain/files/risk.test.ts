import { describe, expect, it } from 'vitest'
import {
  proposeLevel,
  RISK_CHECKS,
  RISK_COUNTRIES_PARAMETER,
  RISK_GRID_DEFAULT,
  RISK_GRID_PARAMETER,
  type RiskEffect,
} from './risk'

/** BO-41's demo grid (back-office PRD, BO-41 [V]): the level it proposes from its factors. */
const f = (effect: RiskEffect, raised = true) => ({ effect, raised })

describe('the level the grid proposes', () => {
  it('is standard with nothing raised', () => {
    expect(proposeLevel([f('enhanced', false), f('one_up', false)])).toBe('standard')
  })
  it('is enhanced for a factor that says so, escalation or not', () => {
    expect(proposeLevel([f('enhanced')])).toBe('enhanced')
    expect(proposeLevel([f('enhanced_escalation'), f('simplified')])).toBe('enhanced')
  })
  it('goes one level up for « Un niveau au-dessus », never past enhanced', () => {
    expect(proposeLevel([f('one_up')])).toBe('enhanced')
    expect(proposeLevel([f('one_up'), f('one_up')])).toBe('enhanced')
  })
  it('is simplified only when every raised factor says so', () => {
    expect(proposeLevel([f('simplified')])).toBe('simplified')
    expect(proposeLevel([f('simplified'), f('one_up')])).toBe('enhanced')
  })
})

describe('the grid and the countries as BO-94 changes them', () => {
  const grid = RISK_CHECKS[RISK_GRID_PARAMETER] as (v: unknown) => unknown
  const countries = RISK_CHECKS[RISK_COUNTRIES_PARAMETER] as (v: unknown) => unknown
  it('takes an effect for each factor of the PRD, and nothing else', () => {
    expect(grid(RISK_GRID_DEFAULT)).toBeNull()
    expect(grid({ ...RISK_GRID_DEFAULT, sector: 'enhanced' })).toBeNull()
    expect(grid({ ...RISK_GRID_DEFAULT, sector: 'lower' })).not.toBeNull()
    const { sector: _left, ...short } = RISK_GRID_DEFAULT
    expect(grid(short)).not.toBeNull()
    expect(grid({ ...RISK_GRID_DEFAULT, extra: 'one_up' })).not.toBeNull()
    expect(grid(['enhanced'])).not.toBeNull()
  })
  it('takes ISO codes, each once', () => {
    expect(countries([])).toBeNull()
    expect(countries(['IR', 'KP'])).toBeNull()
    expect(countries(['ir'])).not.toBeNull()
    expect(countries(['IR', 'IR'])).not.toBeNull()
    expect(countries('IR')).not.toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import {
  SPOT_BOUNDS as page,
  SPOT_SETTINGS,
} from '../../apps/backoffice/src/lib/spot-check-settings'
import {
  SPOT_CHECK_BOUNDS as core,
  SPOT_CHECK_PARAMETER,
} from '../../apps/core/src/domain/remuneration/spot-checks'

// BO-94 « Rémunération » (D3 v202): the page says a setting's error before it sends, `core`
// refuses the same value; the two hold one key and one set of bounds.
describe('the spot check settings’ bounds', () => {
  it('are the same in the back office and in `core`', () => {
    expect(page).toEqual(core)
    expect(SPOT_SETTINGS).toBe(SPOT_CHECK_PARAMETER)
  })
})

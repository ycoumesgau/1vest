import { describe, expect, it } from 'vitest'
import { mayRecord, simulationsShown } from './simulations'

describe('BO-80 simulations, the middle office only (#897)', () => {
  it('shows the buttons, the dialogs and the send to the middle office', () => {
    expect(mayRecord(['middle_office'])).toBe(true)
    expect(simulationsShown(['middle_office'], 'virement')).toEqual({
      buttons: true,
      transfer: true,
      debit: false,
      sends: true,
    })
    expect(simulationsShown(['middle_office'], 'prelevement').debit).toBe(true)
  })

  it('shows nothing to another role, even with ?simuler= in the address', () => {
    for (const roles of [['sales'], ['compliance'], ['admin'], [], undefined]) {
      expect(mayRecord(roles)).toBe(false)
      for (const simulate of ['virement', 'prelevement', undefined])
        expect(simulationsShown(roles, simulate)).toEqual({
          buttons: false,
          transfer: false,
          debit: false,
          sends: false,
        })
    }
  })
})

import { describe, expect, it } from 'vitest'
import { bandLow, gaugeOf } from './concentration'
import type { Subscription } from './core'

const x = { day: (iso: string) => iso.slice(0, 10).split('-').reverse().join('/') }
const alert = (over: Partial<NonNullable<Subscription['concentration']>> = {}) => ({
  threshold: 10,
  band: '300k_to_1m',
  base: 100_000_000,
  declaredAt: '2026-11-25T09:00:00.000Z',
  over: true,
  accepted: null,
  ...over,
})
const sub = (
  over: Partial<Pick<Subscription, 'amount' | 'channel' | 'concentration'>> = {},
): Pick<Subscription, 'amount' | 'channel' | 'concentration'> => ({
  amount: 15_000_000,
  channel: 'advised',
  concentration: alert(),
  ...over,
})

describe('bandLow', () => {
  it('reads the bottom of a band as `core` reads its code, in cents', () => {
    expect(bandLow('300k_to_1m')).toBe(30_000_000)
    expect(bandLow('50k_100k')).toBe(5_000_000)
    expect(bandLow('under_50k')).toBe(null)
    expect(bandLow('over_1m')).toBe(null)
    expect(bandLow(null)).toBe(null)
  })
})

describe('gaugeOf', () => {
  it('draws an advised order over the threshold in euros, its band named, held', () => {
    expect(gaugeOf(sub(), x)).toEqual({
      order: true,
      amount: 150_000,
      base: { amount: 1_000_000, date: '25/11/2026', low: 300_000 },
      threshold: 10,
      accepted: false,
      over: true,
      held: true,
      shown: { amount: 15_000_000, threshold: 10, base: 100_000_000 },
    })
  })

  it('draws no gauge for an advised order under the threshold (`MontantConseille`)', () => {
    expect(gaugeOf(sub({ concentration: alert({ over: false }) }), x)).toBe(null)
  })

  it('draws no gauge for a direct order read only: its amount is typed on `Montant`', () => {
    expect(gaugeOf(sub({ channel: 'direct' }), x)).toBe(null)
  })

  it('draws an amount she types at every amount, the gauge following it (`Montant`)', () => {
    const under = gaugeOf(
      sub({ channel: 'direct', concentration: alert({ over: false }) }),
      x,
      true,
    )
    expect(under?.order).toBe(false)
    expect(under?.held).toBe(false)
    const mine = gaugeOf(sub(), x, true)
    expect(mine?.order).toBe(false)
    expect(mine?.held).toBe(true)
    expect(gaugeOf(sub({ amount: null }), x, true)).toBe(null)
  })

  it('frees « Continuer » only for an acceptance of this amount', () => {
    const at = '2026-11-29T10:00:00.000Z'
    const mine = gaugeOf(sub({ concentration: alert({ accepted: { at, amount: 15_000_000 } }) }), x)
    expect(mine?.held).toBe(false)
    expect(mine?.accepted).toBe(true)
    const other = gaugeOf(sub({ concentration: alert({ accepted: { at, amount: 1 } }) }), x)
    expect(other?.held).toBe(true)
  })

  it('draws nothing without the top of the band, its date, an amount or an alert', () => {
    expect(gaugeOf(sub({ concentration: alert({ base: null }) }), x)).toBe(null)
    expect(gaugeOf(sub({ concentration: alert({ declaredAt: null }) }), x)).toBe(null)
    expect(gaugeOf(sub({ amount: null }), x)).toBe(null)
    expect(gaugeOf(sub({ concentration: null }), x)).toBe(null)
  })
})

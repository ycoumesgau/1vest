import { describe, expect, it } from 'vitest'
import { dateTicksOf } from './business/chart-ticks'

describe('ChartLine, the dates of its x axis', () => {
  it('writes five dates where they fit, fewer on a phone, never two that run into each other', () => {
    // 1280 px: a plot of about 540 px takes five dates, the first and the last among them.
    expect(dateTicksOf(13, 536)).toEqual([0, 3, 6, 9, 12])
    // 390 px (D1 `MFonds`): a plot of about 280 px takes three.
    expect(dateTicksOf(13, 282)).toEqual([0, 6, 12])
    // Never fewer than the first and the last, nor more than the points.
    expect(dateTicksOf(13, 100)).toEqual([0, 12])
    expect(dateTicksOf(2, 536)).toEqual([0, 1])
  })
})

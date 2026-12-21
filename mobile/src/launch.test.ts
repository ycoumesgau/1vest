import { describe, expect, it } from 'vitest'
import {
  advance,
  FOCUS_HEADING,
  LAUNCH,
  launchClock,
  launchCovers,
  launchEnd,
  launchView,
} from './launch'

describe('the wait of the launch screen', () => {
  const start = launchClock(1000)

  it('shows nothing before 2 s, the bar from 2 s, the line from 10 s', () => {
    expect(launchView(start, 2999)).toMatchObject({ bar: false, slow: false })
    expect(launchView(start, 3000)).toMatchObject({ bar: true, slow: false })
    expect(launchView(start, 10_999).slow).toBe(false)
    expect(launchView(start, 11_000)).toMatchObject({ bar: true, slow: true })
  })

  it('caps the progress at 90 % and never takes it back', () => {
    const half = advance(start, 0.5, 1500)
    expect(half).toMatchObject({ progress: 0.5, steppedAt: 1500 })
    expect(advance(half, 0.3, 1600)).toBe(half)
    // The same value again is no step: the clock of the stall keeps running.
    expect(advance(half, 0.5, 2000)).toBe(half)
    const capped = advance(half, 1, 1700)
    expect(advance(capped, 1, 2500)).toBe(capped)
    expect(advance(half, 1, 1700).progress).toBe(LAUNCH.cap)
    expect(advance(half, Number.NaN, 1800)).toBe(half)
  })

  it('stalls once the bar has shown 1.5 s without a step', () => {
    // The bar appears at 3000: no stall before 4500, whatever happened before it.
    expect(launchView(start, 3000).stalled).toBe(false)
    expect(launchView(start, 4499).stalled).toBe(false)
    expect(launchView(start, 4500).stalled).toBe(true)
    const early = advance(start, 0.1, 1200)
    expect(launchView(early, 4499).stalled).toBe(false)
    const moving = advance(start, 0.4, 4000)
    expect(launchView(moving, 5499).stalled).toBe(false)
    expect(launchView(moving, 5500).stalled).toBe(true)
  })

  it('shows the bar at 20 % at least when it appears', () => {
    expect(launchView(start, 3000).progress).toBe(LAUNCH.floor)
    expect(launchView(advance(start, 0.6, 1500), 3000).progress).toBe(0.6)
    expect(launchView(start, 2000).progress).toBe(0)
  })
})

describe('the end of the launch screen', () => {
  it('ends drawn, or hands over to MOB-05 bis or MOB-05, and covers only when nothing else does', () => {
    expect(launchEnd(true, null, false)).toBe('drawn')
    expect(launchEnd(true, 'idle', true)).toBe('drawn')
    expect(launchEnd(false, 'idle', false)).toBe('handover')
    expect(launchEnd(false, 'trying', false)).toBe('handover')
    expect(launchEnd(false, null, true)).toBe('handover')
    expect(launchEnd(false, null, false)).toBe(null)
    expect(launchCovers(false, null, false)).toBe(true)
    expect(launchCovers(false, null, true)).toBe(false)
    expect(launchCovers(false, 'idle', false)).toBe(false)
    expect(launchCovers(true, null, false)).toBe(false)
  })

  it('focuses the first heading of the page, without scrolling', () => {
    const calls: unknown[] = []
    const heading = {
      attrs: {} as Record<string, string>,
      hasAttribute(name: string) {
        return name in this.attrs
      },
      setAttribute(name: string, value: string) {
        this.attrs[name] = value
      },
      focus(options: unknown) {
        calls.push(options)
      },
    }
    const doc = { querySelector: (q: string) => (q.startsWith('h1') ? heading : null) }
    new Function('document', FOCUS_HEADING)(doc)
    expect(heading.attrs.tabindex).toBe('-1')
    expect(calls).toEqual([{ preventScroll: true }])
    // No heading: nothing, and no error.
    expect(() =>
      new Function('document', FOCUS_HEADING)({ querySelector: () => null }),
    ).not.toThrow()
  })
})

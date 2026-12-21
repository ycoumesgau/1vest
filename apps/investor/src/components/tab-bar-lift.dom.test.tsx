// The phone's tab bar lifts what stays at the bottom by its real height (#482; happy-dom lays
// nothing out: the bar's height is given).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { barLift, TabBarLift } from './tab-bar-lift'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)))
const lift = () => document.documentElement.style.getPropertyValue('--iv-sticky-bottom')

/** The bar's box: at the window's bottom (the flat bar), or `above` it (the app's floating bar). */
const sized = (bar: HTMLElement, height: number, above = 0) => {
  bar.getBoundingClientRect = () => ({ height }) as DOMRect
  bar.style.bottom = `${above}px`
}

const phone = (height: number) => {
  document.body.innerHTML =
    '<div class="iv-phone iv-phone--bare"><main></main><nav class="iv-tabbar"></nav></div><div id="app"></div>'
  const bar = document.querySelector('.iv-tabbar') as HTMLElement
  sized(bar, height)
  return bar
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('the tab bar’s lift', () => {
  it('reaches the bar’s top: the flat bar’s height, the floating bar’s with its offset', () => {
    const bar = phone(0)
    expect(barLift({ getBoundingClientRect: () => ({ height: 83.78 }) as DOMRect }, '0px')).toBe(
      '83.78px',
    )
    sized(bar, 64, 20)
    expect(barLift(bar, '20px')).toBe('84px')
    // Not the window's height: a zoom or a keyboard changes it, not the bar's place.
    expect(barLift(bar, 'auto')).toBe('64px')
  })

  it('is none without a bar, or while the keyboard hides it', () => {
    const bar = phone(0)
    expect(barLift(bar, '0px')).toBe(null)
    expect(barLift(null, '0px')).toBe(null)
  })

  it('follows the bar: a label that wraps makes it taller, and it goes with the bar', async () => {
    const bar = phone(69)
    root = createRoot(document.getElementById('app') as HTMLElement)
    act(() => root?.render(<TabBarLift />))
    expect(lift()).toBe('69px')
    sized(bar, 84)
    window.dispatchEvent(new Event('resize'))
    await frame()
    expect(lift()).toBe('84px')
    // The app's floating bar: its height and its offset, read from its computed style.
    sized(bar, 64, 56)
    window.dispatchEvent(new Event('resize'))
    await frame()
    expect(lift()).toBe('120px')
    bar.remove()
    await frame()
    await frame()
    expect(lift()).toBe('')
    act(() => root?.unmount())
    root = null
    expect(lift()).toBe('')
  })
})

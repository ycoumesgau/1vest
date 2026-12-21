// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StickyBar } from './sticky-bar'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The shell's markup as the kit draws it (`screens.tsx`), with the bar's bottom edge set. */
let bottom = 100
const shell = () => {
  document.body.innerHTML =
    '<div class="iv-demobanner"></div><div class="iv-webshell iv-webshell--page"><div class="iv-webshell__main"><header class="iv-webshell__top"></header></div></div><div id="app"></div>'
  const bar = document.querySelector('.iv-webshell__top') as HTMLElement
  bar.getBoundingClientRect = () => ({ bottom }) as DOMRect
}
const top = () => document.documentElement.style.getPropertyValue('--iv-sticky-top')
const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)))

describe('StickyBar keeps a panel under the top bar (#219)', () => {
  beforeEach(() => {
    bottom = 100
    shell()
  })
  afterEach(() => {
    document.documentElement.style.removeProperty('--iv-sticky-top')
  })

  it('sets the bar’s bottom edge at mount, follows the scroll, and leaves no value once gone', async () => {
    const root = createRoot(document.getElementById('app') as HTMLElement)
    await act(async () => root.render(createElement(StickyBar)))
    expect(top()).toBe('100px')
    bottom = 64
    await act(async () => {
      window.dispatchEvent(new Event('scroll'))
      await frame()
    })
    expect(top()).toBe('64px')
    bottom = 80
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await frame()
    })
    expect(top()).toBe('80px')
    await act(async () => root.unmount())
    expect(top()).toBe('')
  })

  it('sets nothing on a page without the bar', async () => {
    document.body.innerHTML = '<div id="app"></div>'
    const root = createRoot(document.getElementById('app') as HTMLElement)
    await act(async () => root.render(createElement(StickyBar)))
    expect(top()).toBe('')
    await act(async () => root.unmount())
  })
})

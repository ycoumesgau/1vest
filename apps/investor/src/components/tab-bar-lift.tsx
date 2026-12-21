'use client'

import { useEffect } from 'react'

/** The phone's tab bar on a page (#482), when it is shown. */
const BAR = '.iv-phone--bare > .iv-tabbar'

/**
 * What stays at the bottom rises to the bar's top edge: its height plus its distance from the
 * window's bottom (`bottom`: 0 for the flat bar, the floating bar's offset, D0 v107), never read
 * from the window's height, which a zoom or a keyboard can change; none without a bar, or while
 * it is hidden (the keyboard open).
 */
export function barLift(
  bar: Pick<Element, 'getBoundingClientRect'> | null,
  bottom: string,
): string | null {
  if (!bar) return null
  const { height } = bar.getBoundingClientRect()
  if (height <= 0) return null
  const offset = Number.parseFloat(bottom)
  return `${Math.round((height + (Number.isFinite(offset) ? Math.max(0, offset) : 0)) * 100) / 100}px`
}

/**
 * The phone's tab bar stays at the window's bottom (#482), and the toasts, the assistant and a
 * field reached by the keyboard keep clear of it through `--iv-sticky-bottom`. The kit's sheet
 * gives the bar's height with one-line labels; a label that wraps (« Portefeuille » at 360 px)
 * makes it taller, and the app's bar floats above the bottom, so where the bar starts is read here, on display and at each change of its size,
 * of the window's, or of the page (the shell shows the bar only at phone width).
 */
export function TabBarLift() {
  useEffect(() => {
    const root = document.documentElement
    let frame = 0
    let last: string | null = null
    let watched: Element | null = null
    const sizes = new ResizeObserver(() => soon())
    const place = () => {
      frame = 0
      const bar = document.querySelector<HTMLElement>(BAR)
      if (bar !== watched) {
        if (watched) sizes.unobserve(watched)
        if (bar) sizes.observe(bar)
        watched = bar
      }
      const value = barLift(bar, bar ? getComputedStyle(bar).bottom : '0px')
      if (value === last) return
      last = value
      if (value === null) root.style.removeProperty('--iv-sticky-bottom')
      else root.style.setProperty('--iv-sticky-bottom', value)
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    window.addEventListener('resize', soon)
    const page = new MutationObserver(soon)
    page.observe(document.body, { childList: true, subtree: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('resize', soon)
      page.disconnect()
      sizes.disconnect()
      root.style.removeProperty('--iv-sticky-bottom')
    }
  }, [])
  return null
}

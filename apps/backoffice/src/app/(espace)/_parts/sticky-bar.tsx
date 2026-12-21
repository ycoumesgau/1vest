'use client'

import { useEffect } from 'react'

/** Where what hangs from the bar starts: its bottom edge in the window, never above it; none
 * without a bar. */
export function barBottom(bar: Pick<Element, 'getBoundingClientRect'> | null): string | null {
  if (!bar) return null
  return `${Math.max(0, Math.round(bar.getBoundingClientRect().bottom))}px`
}

/**
 * The back office's top bar stays at the window's top (D3 `bo.css`: « Only the top bar of the
 * shell stays in place »), while the demonstration banner scrolls away with the page (owner's
 * rule of 27/11). What hangs from the bar (a row's panel, a side column that stays in view)
 * starts under it, never over it: `--iv-sticky-top` is the bar's bottom edge in the window,
 * the banner's height plus the bar's at the top of the page, the bar's alone once the banner
 * has scrolled away (D3 draws the panel from 36 + 64 px at the top of its scroll). A panel with
 * a scrim, or a dialog, still covers the banner and the bar.
 */
export function StickyBar() {
  useEffect(() => {
    const root = document.documentElement
    let frame = 0
    let last = ''
    const place = () => {
      frame = 0
      const value = barBottom(document.querySelector('.iv-webshell__main > .iv-webshell__top'))
      if (value === null || value === last) return
      last = value
      root.style.setProperty('--iv-sticky-top', value)
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    window.addEventListener('scroll', soon, { passive: true })
    window.addEventListener('resize', soon)
    // The banner and the bar change height with their text (a wrapped title, the language).
    const sizes = new ResizeObserver(soon)
    for (const node of document.querySelectorAll('.iv-demobanner, .iv-webshell__top'))
      sizes.observe(node)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', soon)
      window.removeEventListener('resize', soon)
      sizes.disconnect()
      root.style.removeProperty('--iv-sticky-top')
    }
  }, [])
  return null
}

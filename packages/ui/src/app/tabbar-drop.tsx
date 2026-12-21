'use client'

import { useLayoutEffect, useRef } from 'react'

/** A tap whose page never came (a redirect back here, an error, offline): the tab goes back. */
const GIVE_UP_MS = 15000

/**
 * The drop of the floating TabBar (D0 v153): one ink element behind the links, on the shown tab.
 * On a tap, before the page answers, it slides and stretches to the new tab's final size while
 * that tab opens and the old one closes. The final size is read under `.is-measuring`, which
 * stops the transitions for one reading. The first display is placed without animation
 * (`.is-ready` afterwards); without script the shown tab keeps its own ink background. The
 * flat bar hides it (`tabbar-drop.css`) and nothing moves there. Ported from D0's
 * `tabbar-drop-reference.js`. `current` is the href of the tab the router shows.
 */
export function TabBarDrop({ current }: { current?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  // The tab the drop stands on (or is moving to), and the router's own.
  const placed = useRef<HTMLElement | null>(null)
  const routed = useRef(current)
  routed.current = current
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // After every render: the shown tab may have changed by the router (back, a link elsewhere).
  useLayoutEffect(() => {
    const drop = ref.current
    const nav = drop?.parentElement
    if (!drop || !nav) return
    fit(nav)
    const shown = nav.querySelector<HTMLElement>('a[aria-current="page"]')
    if (shown === placed.current) return
    const was = placed.current
    placed.current = shown
    if (!shown) {
      drop.classList.remove('is-ready')
      return
    }
    if (!drop.classList.contains('is-ready') || !was || !nav.contains(was)) {
      drop.classList.remove('is-ready')
      at(drop, measure(nav, shown))
      settle(drop)
      return
    }
    // Moved by the router, not by a tap here: back to the old tab, then the same move as a tap.
    // No style was computed since React's commit, so no transition has started yet.
    shown.removeAttribute('aria-current')
    was.setAttribute('aria-current', 'page')
    go(nav, drop, shown)
  })

  useLayoutEffect(() => {
    const drop = ref.current
    const nav = drop?.parentElement
    if (!drop || !nav) return
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return
      const link = (event.target as Element | null)?.closest('a')
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
      // The flat bar draws no drop: the router alone marks the tab there.
      if (!drawn(drop) || link === placed.current) return
      placed.current = link
      go(nav, drop, link)
      clearTimeout(pending.current)
      // Its page came, or the router went elsewhere: the router's tab is the placed one.
      pending.current = setTimeout(() => {
        pending.current = undefined
        const back = [...nav.querySelectorAll<HTMLElement>('a')].find(
          (a) => a.getAttribute('href') === routed.current,
        )
        if (!back || back === placed.current) return
        placed.current = back
        go(nav, drop, back)
      }, GIVE_UP_MS)
    }
    // Without animation: the bar's look (the app floats it after hydration), the fonts or the
    // width changed the tabs' sizes.
    const replace = () => {
      fit(nav)
      const shown = nav.querySelector<HTMLElement>('a[aria-current="page"]')
      if (!shown) return
      drop.classList.remove('is-ready')
      at(drop, measure(nav, shown))
      settle(drop)
    }
    nav.addEventListener('click', onClick)
    window.addEventListener('resize', replace)
    const look = new MutationObserver(replace)
    look.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-os', 'data-nav', 'data-theme', 'class'],
    })
    let live = true
    document.fonts?.ready.then(() => live && replace())
    // A face that loads later (the names' bold, swapped in) changes their widths too.
    document.fonts?.addEventListener?.('loadingdone', replace)
    return () => {
      live = false
      document.fonts?.removeEventListener?.('loadingdone', replace)
      clearTimeout(pending.current)
      look.disconnect()
      nav.removeEventListener('click', onClick)
      window.removeEventListener('resize', replace)
    }
  }, [])

  return <span ref={ref} className="iv-tabbar__drop" aria-hidden="true" />
}

/**
 * Each name opens to its own width, not to a common maximum: the old name then closes as fast as
 * the new one opens, and the bar's width moves once, from the old tab's size to the new one's,
 * with no swell in between (the owner on build 9, 14 December 2026). Read from the name's content,
 * whatever its current opening; a pixel more for a width the browser rounds down.
 */
function fit(nav: HTMLElement) {
  for (const label of nav.querySelectorAll<HTMLElement>('.iv-tabbar__label')) {
    const width = `${label.scrollWidth + 1}px`
    if (label.style.getPropertyValue('--label-w') !== width)
      label.style.setProperty('--label-w', width)
  }
}

const drawn = (drop: HTMLElement) => getComputedStyle(drop).display !== 'none'

function at(drop: HTMLElement, [x, w]: [number, number]) {
  drop.style.setProperty('--drop-x', `${x}px`)
  drop.style.setProperty('--drop-w', `${w}px`)
}

/** A tab's place and size once its transitions ended, read with them stopped. */
function measure(nav: HTMLElement, tab: HTMLElement): [number, number] {
  nav.classList.add('is-measuring')
  const size: [number, number] = [tab.offsetLeft, tab.offsetWidth]
  nav.classList.remove('is-measuring')
  return size
}

/** Placed with no transition, then ready to move. */
function settle(drop: HTMLElement) {
  void drop.offsetWidth
  drop.classList.add('is-ready')
}

function swap(from: HTMLElement | null, to: HTMLElement) {
  from?.removeAttribute('aria-current')
  to.setAttribute('aria-current', 'page')
}

/**
 * A move: the new tab's final size, read with the transitions stopped and the old tab shown
 * again before they run, so that the tabs and the drop then animate together.
 */
function go(nav: HTMLElement, drop: HTMLElement, link: HTMLElement) {
  const was = nav.querySelector<HTMLElement>('a[aria-current="page"]')
  if (was === link) return
  nav.classList.add('is-measuring')
  swap(was, link)
  const x = link.offsetLeft
  const w = link.offsetWidth
  link.removeAttribute('aria-current')
  was?.setAttribute('aria-current', 'page')
  void nav.offsetWidth
  nav.classList.remove('is-measuring')
  void nav.offsetWidth
  swap(was, link)
  at(drop, [x, w])
}

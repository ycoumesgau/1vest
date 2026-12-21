'use client'

import { useEffect } from 'react'

/**
 * The tab's title names the page, then the space (RGAA 8.6): « Pilotage – Back-office ». It
 * follows the page's heading of level 1, which every screen draws (the shell's title, a record's
 * own, a step's), so that a title replaced in the CMS or a record named at load is followed
 * without a second list of titles; a navigation changes the page's body, so it is followed too. A
 * page without one keeps the space's name alone.
 */
export function titleFor(
  heading: string | null | undefined,
  space: string,
  part?: string | null,
): string {
  const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() || ''
  const page = clean(heading)
  const own = clean(part)
  const named = [own, page].filter((t, i, all) => t && t !== space && all.indexOf(t) === i)
  return named.length ? `${named.join(' – ')} – ${space}` : space
}

/**
 * The part of a section the page shows, where its heading of level 1 names the section (RGAA
 * 8.6): « Annoncer une échéance » under « Opérations », a journey's current step. A screen marks
 * it with `data-page-title`, its value or else its text; the first a person can perceive.
 */
export function pagePart(root: ParentNode): string | null {
  for (const el of root.querySelectorAll('[data-page-title]')) {
    if (el.closest('[hidden],[aria-hidden="true"],[inert]')) continue
    return el.getAttribute('data-page-title') || el.textContent
  }
  return null
}

/**
 * The first heading of level 1 a person can perceive: not inside a hidden or ignored part; an
 * (i) beside it (`InfoTip`, its bubble open or not) is not its name.
 */
export function pageHeading(root: ParentNode): string | null {
  for (const h1 of root.querySelectorAll('h1')) {
    if (h1.closest('[hidden],[aria-hidden="true"],[inert]')) continue
    const named = h1.cloneNode(true) as Element
    for (const tip of named.querySelectorAll('.iv-infotip')) tip.remove()
    return named.textContent
  }
  return null
}

export function DocumentTitle({ space }: { space: string }) {
  useEffect(() => {
    let frame = 0
    // The title this component wrote last: any other than it or the space's name is a page's own
    // (`/demo`, `/parcours/vu` set theirs in their metadata), and is kept.
    let written: string | null = null
    const name = () => {
      const now = document.title
      if (now !== space && now !== written) return
      const next = titleFor(pageHeading(document), space, pagePart(document))
      // Written only when it changes: in a browser, writing the same title replaces the head's
      // text, which this observer would see again at every frame.
      if (now !== next) document.title = next
      written = next
    }
    // A heading drawn or renamed after the page loaded (a record read, the shell's title), and
    // the title the framework writes back from the page's metadata once it has streamed.
    const watch = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(name)
    })
    name()
    watch.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ['data-page-title'],
    })
    watch.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [space])
  return null
}

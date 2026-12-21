'use client'

import { type Locale, t } from '@1vest/i18n'
import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState } from 'react'

/** After this, a screen reader hears that the page is loading (D0 v148: a fast one says nothing). */
const ANNOUNCE_MS = 1000
/** The bar's way to 100 % then its fade (`is-done`, two times `duration-200`). */
const DONE_MS = 400
/** A navigation that never lands (a redirect back here, an error, offline) lets go after this. */
const GIVE_UP_MS = 15000

/**
 * The link a click starts a navigation of this application with, or null: same origin, another
 * address, no new tab, no download, no modifier key. The rest is the browser's own.
 */
export function navigationOf(event: MouseEvent, here: URL): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!link || link.hasAttribute('download')) return null
  if (link.target && link.target !== '_self') return null
  const to = new URL(link.href, here)
  if (to.origin !== here.origin) return null
  if (to.pathname === here.pathname && to.search === here.search) return null
  // The demo's relays and the files are served by routes, not pages (`/auth/…`, an export).
  if (
    /^\/(auth|api)\//.test(to.pathname) ||
    /\/(export|fichier|telecharger|pdf|tableur)\b/.test(to.pathname)
  )
    return null
  return link
}

/** The name a screen reader is told: the link's label or text, else « la page suivante ». */
export const nameOf = (link: HTMLAnchorElement, locale: Locale) =>
  (link.getAttribute('aria-label') ?? link.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || t('portal.nav.loading.page', locale)

/** Stops the timers of a navigation (its announcement, its bar's end). */
function stop(timers: { current: number[] }) {
  for (const id of timers.current) window.clearTimeout(id)
  timers.current = []
}

/**
 * NavPending (D0 v148, a state filled in the frozen design): between a click on a link and the
 * next page, the link stays pressed (`aria-busy`) and a thin bar runs at the top of the window,
 * from 150 ms, to 90 %; the page that arrives takes it to 100 % and removes it. The page in place
 * stays usable; a second click on the same link starts nothing. After a second, a status region
 * says which page is loading.
 */
export function NavPending({ locale }: { locale: Locale }) {
  return (
    // `useSearchParams` waits for the page's parameters: without them the bar simply waits.
    <Suspense fallback={null}>
      <Pending locale={locale} />
    </Suspense>
  )
}

function Pending({ locale }: { locale: Locale }) {
  const path = usePathname()
  const query = useSearchParams().toString()
  const [state, setState] = useState<'idle' | 'active' | 'done'>('idle')
  const [said, setSaid] = useState('')
  const busy = useRef<HTMLAnchorElement | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => {
    /** Ends a navigation: the link let go, the timers stopped, the status emptied. */
    const release = () => {
      busy.current?.removeAttribute('aria-busy')
      busy.current = null
      stop(timers)
      setSaid('')
      setState('idle')
    }
    const onClick = (event: MouseEvent) => {
      const link = navigationOf(event, new URL(window.location.href))
      if (!link) return
      // A second click on the link already loading starts nothing (the router has it already).
      if (busy.current === link) return
      busy.current?.removeAttribute('aria-busy')
      busy.current = link
      link.setAttribute('aria-busy', 'true')
      stop(timers)
      setSaid('')
      setState('active')
      const name = nameOf(link, locale)
      timers.current.push(
        window.setTimeout(
          () => setSaid(t('portal.nav.loading', locale).replace('{{name}}', name)),
          ANNOUNCE_MS,
        ),
        window.setTimeout(release, GIVE_UP_MS),
      )
    }
    // In the capture phase: `next/link` prevents the default in React's own handler, below
    // `document`, so a listener of the bubble phase would only ever see a prevented click.
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [locale])

  // The page arrived (its address changed): the bar ends, the link is released.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the address is the trigger.
  useEffect(() => {
    if (!busy.current) return
    busy.current.removeAttribute('aria-busy')
    busy.current = null
    stop(timers)
    setSaid('')
    setState('done')
    timers.current.push(window.setTimeout(() => setState('idle'), DONE_MS))
  }, [path, query])

  useEffect(
    () => () => {
      busy.current?.removeAttribute('aria-busy')
      stop(timers)
    },
    [],
  )

  return (
    <>
      {state !== 'idle' && (
        <div
          className={`iv-navprogress ${state === 'active' ? 'is-active' : 'is-done'}`}
          aria-hidden="true"
        >
          <span className="iv-navprogress__bar" />
        </div>
      )}
      <p className="iv-sr" role="status">
        {said}
      </p>
    </>
  )
}

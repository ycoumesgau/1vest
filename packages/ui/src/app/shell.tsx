'use client'

import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import type { WithLocale } from '../core'
import {
  claimInert,
  drawerKey,
  focusableSelector,
  sideNavMedia,
  sideNavState,
  sideNavTip,
} from '../helpers'
import { IconButton } from './actions'
import { SideNav } from './navigation'
import { WebShell, type WebShellBar } from './screens'

const storageKey = 'onevest.sidenav.collapsed'

function stored(): boolean | undefined {
  try {
    const value = window.localStorage.getItem(storageKey)
    return value === null ? undefined : value === 'true'
  } catch {
    return undefined
  }
}

/**
 * CollapsibleWebShell: WebShell with the SideNav that folds (D0 v14) and becomes a drawer under
 * 840 px (D0 v17). The choice to fold is kept on the device; with none, the menu is folded under
 * 1200 px. The drawer opens from the « Menu » button: focus goes to « Fermer le menu », Tab loops
 * inside the menu, the rest of the shell is inert; Escape, the scrim, the close button or an entry
 * close it, and focus returns to « Menu ». While it is open, the rest of the page is inert: the
 * shell's main area, and every element of the page outside the shell (a banner). The server renders
 * it unfolded; the browser applies the width and the choice once loaded, and until then the sheet
 * keeps the column out of the way under 840 px (kit.css). D0 keeps the tab bar for the investor's
 * phone: a portal with a TabBar renders AppShell there, not this shell. With `bar` (D0 v56, the
 * partner space) the toggle sits in the full-width bar and the menu has no top line; under 840 px
 * the same button opens the drawer, whose top holds both brands, and `bar.searchField` heads the
 * drawer under 600 px. Without `bar`, `search` (D3 v109, v111, the back office) is the same field
 * in the drawer: under 840 px, where the page leaves its search field out of the bar, a
 * « Rechercher » button stands before the bar's other actions and opens the drawer with the focus in that field,
 * which heads it; closed, the focus goes back to that button.
 */
export function CollapsibleWebShell({
  nav,
  bar,
  search,
  topActions,
  locale,
  ...shell
}: {
  nav: Omit<
    ComponentProps<typeof SideNav>,
    'id' | 'collapsed' | 'onToggle' | 'drawer' | 'locale' | 'bar'
  >
  /** The partner space's full-width bar: its firm and its search (D0 v56). */
  bar?: Omit<WebShellBar, 'onToggle' | 'menuId' | 'searchField'> & {
    /** The search field that heads the drawer under 600 px, where the bar's search leaves. */
    searchField: ReactElement
  }
  /** Under 840 px without `bar`: the application's name beside the logo in the bar (WebShell). */
  brand?: string
  /** Without `bar`: the search field the drawer opens on under 840 px, and the button's name. */
  search?: { field: ReactElement; label: string }
  title: ReactNode
  crumb?: ReactNode
  /** A line under the title (WebShell's `meta`). */
  meta?: ReactNode
  topActions?: ReactNode
  children: ReactNode
  aside?: ReactNode
  /** AppFooter, under the content (WebShell's `footer`). */
  footer?: ReactNode
  frame?: boolean
  mainId?: string
} & WithLocale) {
  const id = useId()
  const hasBar = useRef(bar !== undefined)
  hasBar.current = bar !== undefined
  const [collapsed, setCollapsed] = useState(false)
  const [isDrawer, setDrawer] = useState(false)
  const [open, setOpen] = useState(false)
  // Closed by the person, the drawer gives focus back to « Menu » once the page is no longer
  // inert (the button is inside it).
  const returnFocus = useRef(false)
  // What opened the drawer, which gets the focus back: « Menu », or the phone's search button.
  const opener = useRef<'menu' | 'search'>('menu')
  const toMenu = useRef(false)
  // Focus on what only the drawer draws (its top line, its search field) goes to the bar's button
  // as the window widens past 840 px: beside the bar, the menu has neither.
  const toToggle = useRef(false)
  const closeDrawer = () => {
    returnFocus.current = true
    setOpen(false)
  }
  useEffect(() => {
    if (isDrawer && toMenu.current) {
      toMenu.current = false
      document.getElementById(`${id}-open`)?.focus()
    } else if (!isDrawer && toToggle.current) {
      toToggle.current = false
      const shell = document.getElementById(id)?.closest('.iv-webshell')
      // With a bar, its « Menu » button; without, the field the page's bar draws at desk width
      // (the same search), else the menu's own button.
      ;(hasBar.current
        ? shell?.querySelector<HTMLElement>('.iv-webshell__bar > .iv-webshell__toggle')
        : (shell?.querySelector<HTMLElement>('.iv-webshell__end input') ??
          document.getElementById(id)?.querySelector<HTMLElement>('.iv-sidenav__toggle'))
      )?.focus()
    }
  }, [id, isDrawer])
  useEffect(() => {
    if (open || !returnFocus.current) return
    returnFocus.current = false
    const back = opener.current === 'search' ? `${id}-search` : `${id}-open`
    // A search button hidden meanwhile (by a page's own styles) leaves the focus to « Menu ».
    const button = document.getElementById(back)
    ;(button?.getClientRects().length ? button : document.getElementById(`${id}-open`))?.focus()
  }, [id, open])
  useEffect(() => {
    const small = window.matchMedia(sideNavMedia.narrow)
    const tiny = window.matchMedia(sideNavMedia.drawer)
    const apply = () => {
      const state = sideNavState({ stored: stored(), narrow: small.matches, drawer: tiny.matches })
      // Focus in the menu as it leaves the page for the drawer goes to « Menu », not the body.
      const inMenu = document.getElementById(id)?.contains(document.activeElement)
      if (state.drawer && inMenu) toMenu.current = true
      // Without a bar, only the drawer's search field leaves (its top line stays, as the menu's).
      if (
        !state.drawer &&
        inMenu &&
        document.activeElement?.closest(
          hasBar.current ? '.iv-sidenav__top, .iv-sidenav__search' : '.iv-sidenav__search',
        )
      )
        toToggle.current = true
      setDrawer(state.drawer)
      setCollapsed(state.collapsed)
      if (!state.drawer) setOpen(false)
    }
    apply()
    small.addEventListener('change', apply)
    tiny.addEventListener('change', apply)
    return () => {
      small.removeEventListener('change', apply)
      tiny.removeEventListener('change', apply)
    }
  }, [id])
  // Folded, each entry's name is a tooltip fixed to the window (kit.css): place it beside the
  // entry the pointer or the keyboard is on, so the column can keep scrolling inside itself.
  useEffect(() => {
    const menu = document.getElementById(id)
    if (!menu || !collapsed) return
    const placeOn = (entry: Element | null | undefined) => {
      const label = entry?.querySelector<HTMLElement>('.iv-sidenav__label')
      if (!entry || !label || !menu.contains(entry)) return
      const rtl = getComputedStyle(menu).direction === 'rtl'
      const tip = sideNavTip(entry.getBoundingClientRect(), rtl, window.innerWidth)
      label.style.setProperty('--iv-tip-x', `${tip.x}px`)
      label.style.setProperty('--iv-tip-y', `${tip.y}px`)
    }
    const place = (event: Event) => placeOn((event.target as Element | null)?.closest?.('a'))
    // A scroll of the column or of the page moves the entry under a tooltip that shows.
    const follow = () =>
      placeOn(menu.querySelector('a:hover') ?? document.activeElement?.closest('a'))
    // Escape hides the tooltip that shows, without moving the pointer or the focus (RGAA 10.13,
    // WCAG 1.4.13); it shows again on the next entry the pointer or the keyboard reaches.
    const hide = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || menu.classList.contains('is-tips-off')) return
      const shown = menu.querySelector('a:hover') ?? document.activeElement?.closest('a')
      if (!shown || !menu.contains(shown)) return
      menu.classList.add('is-tips-off')
    }
    let last: Element | null = null
    // The pointer out of the menu: the next entry it reaches shows its name again.
    const show = () => {
      menu.classList.remove('is-tips-off')
      last = null
    }
    const enter = (event: Event) => {
      const entry = (event.target as Element | null)?.closest?.('a') ?? null
      if (entry !== last) menu.classList.remove('is-tips-off')
      last = entry
      place(event)
    }
    menu.addEventListener('pointerover', enter)
    menu.addEventListener('focusin', enter)
    menu.addEventListener('pointerleave', show)
    // The focus out of the menu, likewise: coming back to the same entry shows its name.
    const away = (event: FocusEvent) => {
      if (!menu.contains(event.relatedTarget as Node | null)) show()
    }
    menu.addEventListener('focusout', away)
    document.addEventListener('keydown', hide)
    menu.addEventListener('scroll', follow, { capture: true, passive: true })
    window.addEventListener('scroll', follow, { passive: true })
    return () => {
      menu.removeEventListener('pointerover', enter)
      menu.removeEventListener('focusin', enter)
      menu.removeEventListener('pointerleave', show)
      menu.removeEventListener('focusout', away)
      document.removeEventListener('keydown', hide)
      menu.classList.remove('is-tips-off')
      menu.removeEventListener('scroll', follow, { capture: true })
      window.removeEventListener('scroll', follow)
    }
  }, [id, collapsed])
  // The open drawer is a modal dialog: focus inside, Tab loops, Escape and the scrim close it.
  useEffect(() => {
    const menu = document.getElementById(id)
    if (!isDrawer || !open || !menu) return
    // The shell, around the menu or around its row (`bar`, D0 v60).
    const shell = menu.closest('.iv-webshell')
    const scrim = shell?.querySelector('.iv-webshell__scrim')
    // The rest of the page, outside the shell, is inert too (D0 v17): each sibling on the way up
    // to the body, restored on closing; one the page had made inert stays so. The count is
    // shared with the modals (`claimInert`): closing the drawer under an open modal leaves the
    // page held. The modals' layer is left free: a Dialog opened from the drawer (« Se
    // déconnecter ») is drawn there, over it.
    const outside: (() => void)[] = []
    for (let node: Element | null | undefined = shell; node && node !== document.body; ) {
      const parent: Element | null = node.parentElement
      for (const sibling of parent?.children ?? []) {
        if (sibling !== node && !sibling.hasAttribute('data-iv-modals'))
          outside.push(claimInert(sibling))
      }
      node = parent
    }
    const close = () => {
      returnFocus.current = true
      setOpen(false)
    }
    const field =
      opener.current === 'search'
        ? menu.querySelector<HTMLElement>('.iv-sidenav__search input')
        : null
    ;(field ?? menu.querySelector<HTMLElement>('.iv-sidenav__toggle'))?.focus()
    const keys = (event: KeyboardEvent) => {
      // Under a modal opened from the drawer, the drawer is inert: the modal answers the keys.
      if (menu.closest('[inert]')) return
      // Tab's stops: what can take focus and is drawn (a closed Disclosure's content is not).
      const stops = [...menu.querySelectorAll<HTMLElement>(focusableSelector)].filter(
        (stop) => stop.getClientRects().length > 0,
      )
      const action = drawerKey(event.key, event.shiftKey, {
        index: stops.indexOf(document.activeElement as HTMLElement),
        count: stops.length,
        // An open menu inside (the scope's) closes first, on its own Escape.
        menuOpen: menu.querySelector('[aria-haspopup="menu"][aria-expanded="true"]') !== null,
      })
      if (action === 'close') close()
      else if (action) {
        event.preventDefault()
        stops[action.focus]?.focus()
      }
    }
    const pick = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.('a[href]')) close()
    }
    document.addEventListener('keydown', keys)
    menu.addEventListener('click', pick)
    scrim?.addEventListener('click', close)
    return () => {
      document.removeEventListener('keydown', keys)
      menu.removeEventListener('click', pick)
      scrim?.removeEventListener('click', close)
      for (const release of outside) release()
    }
  }, [id, isDrawer, open])
  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      window.localStorage.setItem(storageKey, String(next))
    } catch {
      // A private window may refuse storage: the choice then lasts for the page only.
    }
  }
  const searchButton = isDrawer && search && !bar && (
    <IconButton
      id={`${id}-search`}
      icon="search"
      label={search.label}
      className="iv-webshell__searchbtn"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={id}
      onClick={() => {
        opener.current = 'search'
        setOpen(true)
      }}
    />
  )
  return (
    <WebShell
      {...shell}
      home={nav.home}
      linkAs={nav.linkAs}
      topActions={
        searchButton ? (
          <>
            {searchButton}
            {topActions}
          </>
        ) : (
          topActions
        )
      }
      collapsed={collapsed}
      adaptive
      drawer={
        isDrawer
          ? {
              open,
              menuId: id,
              onOpen: () => {
                opener.current = 'menu'
                setOpen(true)
              },
            }
          : undefined
      }
      bar={bar && { ...bar, menuId: id, onToggle: isDrawer ? undefined : toggle }}
      locale={locale}
      nav={
        <SideNav
          {...nav}
          id={id}
          bar={bar && { firm: bar.firm, search: bar.searchField }}
          search={bar ? undefined : search?.field}
          collapsed={collapsed}
          onToggle={isDrawer ? undefined : toggle}
          drawer={isDrawer ? { onClose: closeDrawer } : undefined}
          locale={locale}
        />
      }
    />
  )
}

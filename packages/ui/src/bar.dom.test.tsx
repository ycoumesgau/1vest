// The partner space's shell (D0 v56): a bar across the window holds the toggle, the two logos and
// the space's name, then the search and the account; the menu under it has no top line. Under
// 840 px the same button opens the drawer, whose top holds both brands and whose search field
// heads the entries (D0 v60). happy-dom does no layout: what the sheet hides under 600 px is
// measured in a browser.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CollapsibleWebShell } from './app/shell'
import { sideNavMedia } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

const items = [
  { href: '#clients', label: 'Clients', icon: 'group' as const, current: true },
  { href: '#agenda', label: 'Agenda', icon: 'calendar' as const },
]

let root: Root

function width(px: number) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
  })
}

function render(frame = false) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => {
    root.render(
      <CollapsibleWebShell
        nav={{ label: 'Navigation principale', groups: [{ items }] }}
        bar={{
          firm: { name: 'Hélianthe Patrimoine', logo: '/helianthe.svg' },
          search: (
            <button type="button" className="iv-iconbtn" id="search">
              {'Rechercher un client'}
            </button>
          ),
          searchField: <input type="search" id="field" aria-label="Rechercher un client" />,
        }}
        topActions={
          <button type="button" className="iv-iconbtn" id="bell">
            {'Notifications'}
          </button>
        }
        title="Clients"
        frame={frame}
      >
        <p>{'Contenu'}</p>
      </CollapsibleWebShell>,
    )
  })
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector) as HTMLElement
const shell = () => q('.iv-webshell')
const toggle = () => q('.iv-webshell__bar > .iv-webshell__toggle')
const children = (element: Element) => [...element.children].map((child) => child.className)

function click(element: HTMLElement) {
  act(() => element.click())
}

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('CollapsibleWebShell with the partner space’s bar (D0 v56)', () => {
  it('the bar first, across the shell; under it the menu without its top line, then the page', () => {
    width(1280)
    render()
    expect(shell().className).toBe(
      'iv-webshell iv-webshell--bar iv-webshell--page iv-webshell--adaptive',
    )
    expect(children(shell())).toEqual(['iv-webshell__bar', 'iv-webshell__row'])
    expect(children(q('.iv-webshell__bar'))).toEqual([
      'iv-iconbtn iv-webshell__toggle',
      'iv-cobrand__logos',
      'iv-webshell__end',
    ])
    // 1vest first, a rule, then the firm, named by its logo's text.
    const logos = q('.iv-cobrand__logos')
    expect(logos.querySelector('.iv-cobrand__ez')?.getAttribute('alt')).toBe('1vest')
    expect(logos.querySelector('.iv-cobrand__sep')?.getAttribute('aria-hidden')).toBe('true')
    expect(logos.lastElementChild?.outerHTML).toBe(
      '<span class="iv-firmlogo"><img alt="Hélianthe Patrimoine" src="/helianthe.svg"></span>',
    )
    expect(document.querySelector('.iv-cobrand__app')).toBeNull()
    // The search first at the end: the sheet takes that first button out under 600 px.
    expect([...q('.iv-webshell__end').children].map((child) => child.id)).toEqual([
      'search',
      'bell',
    ])
    const menu = q('.iv-sidenav')
    expect(menu.parentElement?.className).toBe('iv-webshell__row')
    expect(menu.querySelector('.iv-sidenav__top, .iv-sidenav__logo, button')).toBeNull()
    expect(menu.nextElementSibling?.className).toBe('iv-webshell__main')
    // The page's top holds the titles alone: no logo, no button.
    expect(q('.iv-webshell__top').innerHTML).toBe(
      '<div class="iv-webshell__titles"><h1 class="iv-t-title-2">Clients</h1></div>',
    )
    expect(document.querySelector('.iv-sidenav__search')).toBeNull()
  })

  it('the bar’s button folds the menu and stays in place; the choice is kept', () => {
    width(1280)
    render()
    const button = toggle()
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-expanded')]).toEqual([
      'Menu latéral',
      'true',
    ])
    expect(button.getAttribute('aria-controls')).toBe(q('.iv-sidenav').id)
    click(button)
    expect(toggle() === button).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.title).toBe('Déplier le menu')
    // D0 v66: the shell has no folded form of its own; only the menu folds.
    expect(shell().classList.contains('iv-webshell--collapsed')).toBe(false)
    expect(document.querySelector('.iv-cobrand__app')).toBeNull()
    expect(q('.iv-sidenav').classList.contains('iv-sidenav--collapsed')).toBe(true)
    // Folded, no logo comes into the page's top: the bar holds it.
    expect(document.querySelector('.iv-webshell__logo')).toBeNull()
    expect(window.localStorage.getItem('onevest.sidenav.collapsed')).toBe('true')
  })

  it('under 840 px, the same place opens the drawer: both brands, then the search field; it closes back to it', () => {
    width(700)
    render()
    const button = toggle()
    expect(shell().classList.contains('iv-webshell--drawer')).toBe(true)
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-haspopup')]).toEqual([
      'Menu',
      'dialog',
    ])
    // The menu stays in the row (the sheet takes it out of the page, D0 v60); the scrim before.
    const menu = q('.iv-sidenav')
    expect(children(shell())).toEqual([
      'iv-webshell__bar',
      'iv-webshell__scrim',
      'iv-webshell__row',
    ])
    expect(menu.parentElement?.className).toBe('iv-webshell__row')
    expect(button.getAttribute('aria-controls')).toBe(menu.id)
    // Its top holds 1vest, a rule, the firm, then « Fermer le menu »; the field, then the entries.
    expect(children(menu).slice(0, 3)).toEqual([
      'iv-sidenav__top',
      'iv-sidenav__search',
      'iv-sidenav__nav iv-sidenav__entries',
    ])
    expect(children(q('.iv-sidenav__top'))).toEqual([
      'iv-cobrand__logos',
      'iv-iconbtn iv-sidenav__toggle',
    ])
    expect(q('.iv-sidenav__top .iv-firmlogo img').getAttribute('alt')).toBe('Hélianthe Patrimoine')
    expect(menu.querySelector('.iv-sidenav__search > #field')).not.toBeNull()
    expect(menu.querySelector('#search')).toBeNull()
    click(button)
    expect(shell().classList.contains('is-open')).toBe(true)
    expect(document.activeElement === menu.querySelector('.iv-sidenav__toggle')).toBe(true)
    expect(q('.iv-webshell__bar').hasAttribute('inert')).toBe(true)
    expect(q('.iv-webshell__main').hasAttribute('inert')).toBe(true)
    // The drawer, its row and the scrim that closes it stay live: only what is around them is held.
    for (const live of ['.iv-webshell__scrim', '.iv-webshell__row', '.iv-sidenav'])
      expect(q(live).closest('[inert]')).toBeNull()
    // The scrim closes it: found in the shell, around the row.
    click(q('.iv-webshell__scrim'))
    expect(shell().classList.contains('is-open')).toBe(false)
    expect(document.activeElement === toggle()).toBe(true)
    click(button)
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(shell().classList.contains('is-open')).toBe(false)
    expect(q('.iv-webshell__bar').hasAttribute('inert')).toBe(false)
    expect(document.activeElement === toggle()).toBe(true)
  })

  // What only the drawer draws: its top line and its search field. Focus on either, as the window
  // widens past 840 px, goes to the bar's button; focus on an entry stays on it.
  it.each([
    ['« Fermer le menu »', '.iv-sidenav__toggle', () => toggle()],
    ['the drawer’s search field', '#field', () => toggle()],
    ['an entry', '.iv-sidenav a[href="#agenda"]', () => q('.iv-sidenav a[href="#agenda"]')],
  ])('widened past 840 px with focus on %s', (_, start, end) => {
    // happy-dom does not tell a media query's listeners of a new viewport: the queries are faked.
    const listeners = new Set<() => void>()
    let matching: string[] = [sideNavMedia.narrow, sideNavMedia.drawer]
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      get matches() {
        return matching.includes(query)
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })) as unknown as typeof window.matchMedia
    try {
      render()
      click(toggle())
      act(() => q(start).focus())
      expect(document.activeElement === q(start)).toBe(true)
      matching = []
      act(() => {
        for (const listener of [...listeners]) listener()
      })
      expect(shell().classList.contains('iv-webshell--drawer')).toBe(false)
      expect(document.querySelector('.iv-sidenav__toggle, .iv-sidenav__search')).toBeNull()
      expect(document.activeElement === end()).toBe(true)
      expect(toggle().getAttribute('aria-label')).toBe('Menu latéral')
    } finally {
      window.matchMedia = real
    }
  })

  it('framed (the gallery), its skip link is held with the page while the drawer is open', () => {
    width(700)
    render(true)
    expect(q('.iv-skiplink').hasAttribute('inert')).toBe(false)
    click(toggle())
    expect(q('.iv-skiplink').hasAttribute('inert')).toBe(true)
  })
})

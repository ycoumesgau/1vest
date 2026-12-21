// The drawer's wiring in a DOM (happy-dom): focus, Tab, Escape, the scrim, an entry, the inert
// page and the change of width. happy-dom does no layout: every element counts as drawn
// (`getClientRects` always gives one box), so the filter of what is drawn, and what `inert` stops
// besides focus (happy-dom refuses focus inside an inert tree), are measured in a browser.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SkipLink } from './app/screens'
import { CollapsibleWebShell } from './app/shell'
import { EntitySwitcher } from './business/institutional'
import { focusableSelector } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

const items = [
  { href: '#home', label: 'Accueil', icon: 'home' as const, current: true },
  { href: '#documents', label: 'Documents', icon: 'folder' as const },
]
const perimeters = [
  { id: 'group', icon: 'graph' as const, name: 'Groupe Quercine', sub: '2 entités', group: 'G' },
  { id: 'vie', icon: 'entity' as const, name: 'Quercine Vie', sub: 'SA', group: 'E' },
]

let root: Root
let host: HTMLElement

function width(px: number) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
  })
}

function render() {
  document.body.innerHTML = '<div class="banner"><a href="#x">Démonstration</a></div><div></div>'
  host = document.body.lastElementChild as HTMLElement
  root = createRoot(host)
  act(() => {
    root.render(
      <>
        <SkipLink />
        <CollapsibleWebShell
          nav={{
            label: 'Navigation',
            groups: [{ items }],
            scope: (
              <EntitySwitcher
                label="Périmètre"
                perimeters={perimeters}
                value="group"
                onChange={() => undefined}
              />
            ),
          }}
          title="Portefeuille"
        >
          <p>Contenu</p>
        </CollapsibleWebShell>
      </>,
    )
  })
}

const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector)
const shell = () => q('.iv-webshell') as HTMLElement
const menuButton = () => q('.iv-webshell__menu') as HTMLElement
const closeButton = () => q('.iv-sidenav__toggle') as HTMLElement
const isOpen = () => shell().classList.contains('is-open')
const banner = () => q('.banner') as HTMLElement

function key(name: string, shift = false) {
  const event = new KeyboardEvent('keydown', {
    key: name,
    shiftKey: shift,
    bubbles: true,
    cancelable: true,
  })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
  return event
}

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    ;(element as HTMLElement).click()
  })
}

function openDrawer() {
  click(menuButton())
  expect(isOpen()).toBe(true)
}

beforeEach(() => {
  window.localStorage.clear()
  width(700)
  render()
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('CollapsibleWebShell under 840 px (D0 v17 drawer)', () => {
  it('opens from « Menu », focus on « Fermer le menu », the page outside the menu inert', () => {
    expect(shell().classList.contains('iv-webshell--drawer')).toBe(true)
    expect(isOpen()).toBe(false)
    openDrawer()
    expect(document.activeElement === closeButton()).toBe(true)
    expect(menuButton().getAttribute('aria-expanded')).toBe('true')
    expect(q('.iv-webshell__main')?.hasAttribute('inert')).toBe(true)
    expect(banner().hasAttribute('inert')).toBe(true)
    expect(q('.iv-sidenav')?.hasAttribute('inert')).toBe(false)
    // The page's skip link, before the shell, is out of reach too.
    expect(q('.iv-skiplink')?.hasAttribute('inert')).toBe(true)
    expect(q('main.iv-webshell__body')?.id).toBe('contenu')
  })

  it('loops Tab inside the menu, both ways', () => {
    openDrawer()
    const stops = [...(q('.iv-sidenav') as HTMLElement).querySelectorAll<HTMLElement>('a, button')]
    const first = stops[0] as HTMLElement
    const last = stops[stops.length - 1] as HTMLElement
    act(() => last.focus())
    expect(key('Tab').defaultPrevented).toBe(true)
    expect(document.activeElement === first).toBe(true)
    expect(key('Tab', true).defaultPrevented).toBe(true)
    expect(document.activeElement === last).toBe(true)
    // Between the ends the browser moves focus itself.
    act(() => first.focus())
    expect(key('Tab').defaultPrevented).toBe(false)
  })

  it('closes on Escape, focus back on « Menu », the page no longer inert', () => {
    openDrawer()
    key('Escape')
    expect(isOpen()).toBe(false)
    expect(document.activeElement === menuButton()).toBe(true)
    expect(banner().hasAttribute('inert')).toBe(false)
    expect(q('.iv-webshell__main')?.hasAttribute('inert')).toBe(false)
    expect(q('.iv-skiplink')?.hasAttribute('inert')).toBe(false)
  })

  it('closes on the scrim, the close button and an entry, focus back on « Menu »', () => {
    for (const target of [
      () => q('.iv-webshell__scrim') as HTMLElement,
      closeButton,
      () => q('.iv-sidenav__entries a[href="#documents"]') as HTMLElement,
    ]) {
      openDrawer()
      click(target())
      expect(isOpen()).toBe(false)
      expect(document.activeElement === menuButton()).toBe(true)
    }
  })

  it('an open scope menu takes the first Escape, the drawer the second', () => {
    openDrawer()
    const scope = q('.iv-sidenav__scope .iv-entityswitch__btn') as HTMLElement
    click(scope)
    expect(scope.getAttribute('aria-expanded')).toBe('true')
    key('Escape')
    expect(scope.getAttribute('aria-expanded')).toBe('false')
    expect(isOpen()).toBe(true)
    expect(document.activeElement === scope).toBe(true)
    key('Escape')
    expect(isOpen()).toBe(false)
    expect(document.activeElement === menuButton()).toBe(true)
  })

  it('once closed, the drawer leaves the keys alone and the page as it found it', () => {
    // An element the page had made inert itself stays inert after the drawer closes.
    const own = document.createElement('section')
    own.setAttribute('inert', '')
    document.body.prepend(own)
    openDrawer()
    key('Escape')
    expect(own.hasAttribute('inert')).toBe(true)
    // No key handler is left behind: Tab and Shift+Tab are the browser's, Escape does nothing.
    act(() => menuButton().focus())
    expect(key('Tab').defaultPrevented).toBe(false)
    expect(key('Tab', true).defaultPrevented).toBe(false)
    key('Escape')
    expect(isOpen()).toBe(false)
    expect(document.activeElement === menuButton()).toBe(true)
  })

  it('a choice in the scope menu gives focus back to its button, the drawer still open', () => {
    openDrawer()
    const scope = q('.iv-sidenav__scope .iv-entityswitch__btn') as HTMLElement
    click(scope)
    click(q('.iv-sidenav__scope [role="menuitemradio"]:not([aria-checked="true"])') as HTMLElement)
    expect(scope.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement === scope).toBe(true)
    expect(isOpen()).toBe(true)
  })

  it('widening past 840 px while open leaves the drawer and lifts inert', () => {
    openDrawer()
    width(1000)
    expect(shell().classList.contains('iv-webshell--drawer')).toBe(false)
    expect(isOpen()).toBe(false)
    expect(banner().hasAttribute('inert')).toBe(false)
    width(700)
    expect(isOpen()).toBe(false)
  })

  it('narrowing with focus in the menu puts focus on « Menu »', () => {
    width(1000)
    act(() => (q('.iv-sidenav__entries a') as HTMLElement).focus())
    width(700)
    expect(document.activeElement === menuButton()).toBe(true)
  })
})

describe("CollapsibleWebShell folded (840 to 1,199 px): the entries' tooltips (RGAA 10.13)", () => {
  const menu = () => q('.iv-sidenav') as HTMLElement
  const entry = (n: number) => menu().querySelectorAll('a')[n] as HTMLElement
  it('Escape hides the tooltip of the focused entry; the next entry shows its own', () => {
    width(1000)
    expect(menu().classList.contains('iv-sidenav--collapsed')).toBe(true)
    act(() => entry(0).focus())
    key('Escape')
    expect(menu().classList.contains('is-tips-off')).toBe(true)
    // The focus stays where it was: Escape only hides.
    expect(document.activeElement === entry(0)).toBe(true)
    act(() => entry(1).focus())
    expect(menu().classList.contains('is-tips-off')).toBe(false)
  })
  it('the focus leaving the menu and coming back to the same entry shows its name again', () => {
    width(1000)
    act(() => entry(0).focus())
    key('Escape')
    const outside = document.body.appendChild(document.createElement('button'))
    act(() => outside.focus())
    act(() => entry(0).focus())
    expect(menu().classList.contains('is-tips-off')).toBe(false)
  })
  it('Escape with no entry hovered or focused leaves the tooltips alone', () => {
    width(1000)
    act(() => (q('.iv-webshell p') as HTMLElement | null)?.focus())
    key('Escape')
    expect(menu().classList.contains('is-tips-off')).toBe(false)
  })
})

describe('focusableSelector', () => {
  it('matches what Tab reaches, never what is disabled, hidden or taken out of the order', () => {
    document.body.innerHTML = [
      '<a href="#a" id="y1">a</a>',
      '<a id="n1">no href</a>',
      '<button id="y2">b</button>',
      '<button disabled id="n2">b</button>',
      '<button tabindex="-1" id="n3">b</button>',
      '<a href="#b" tabindex="-1" id="n4">b</a>',
      '<input id="y3" />',
      '<input type="hidden" id="n5" />',
      '<input disabled id="n6" />',
      '<select id="y4"></select>',
      '<textarea id="y5"></textarea>',
      '<details><summary id="y6">s</summary></details>',
      '<div tabindex="0" id="y7">d</div>',
      '<div tabindex="-1" id="n7">d</div>',
    ].join('')
    const ids = [...document.querySelectorAll(focusableSelector)].map((element) => element.id)
    expect(ids.join(' ')).toBe('y1 y2 y3 y4 y5 y6 y7')
  })
})

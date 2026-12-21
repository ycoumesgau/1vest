// The back office's phone shell (D3 v109, `BO-21-papier-390`, `-enregistrer-390`), in a DOM
// (happy-dom): the page's actions folded into one « Actions » menu, a Dialog's sheet with its
// action first, and the bar's search button that opens the drawer on its field. happy-dom does no
// layout: the widths are media queries only (`setViewport`), and what CSS hides is not seen here.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Dialog } from './app/feedback'
import { SearchField } from './app/inputs'
import { PageActions } from './app/pageactions'
import { CollapsibleWebShell } from './app/shell'
import { sideNavMedia } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

let root: Root | undefined

function width(px: number) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
  })
}

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const texts = (selector: string) => all(selector).map((e) => e.textContent)
function key(name: string, on: Element | null = document.activeElement) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    ;(on ?? document.body).dispatchEvent(event)
  })
  return event
}
const click = (element: Element | null) =>
  act(() => {
    element?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    ;(element as HTMLElement | null)?.click()
  })

const actions = [
  { label: 'Ouvrir une demande', href: '#demande' },
  { label: 'Refuser', href: '#refuser', primary: true },
  { label: 'Simuler', href: '#simuler' },
]

describe('PageActions', () => {
  const page = () => (
    <>
      <PageActions actions={actions} locale="fr" />
      <button type="button" id="ailleurs">
        {'Ailleurs'}
      </button>
    </>
  )
  const toggle = () => q('.iv-pageactions__toggle') as HTMLElement
  const menu = () => q('.iv-pageactions__menu')
  const focused = () => document.activeElement?.textContent

  it('from 600 px: a row of buttons, in their order, the primary marked', () => {
    width(1280)
    mount(page())
    expect(texts('.iv-pageactions > a')).toEqual(actions.map((a) => a.label))
    expect(all('.iv-pageactions > a').map((a) => a.className)).toEqual([
      'iv-button iv-button--secondary',
      'iv-button iv-button--primary',
      'iv-button iv-button--secondary',
    ])
    expect(toggle()).toBe(null)
    expect(q('[role="menu"]')).toBe(null)
  })

  it('under 600 px: one « Actions » menu button, its menu closed', () => {
    width(390)
    mount(page())
    expect(toggle().textContent).toBe('Actions')
    expect(toggle().getAttribute('aria-haspopup')).toBe('menu')
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(all('.iv-pageactions a').length).toBe(0)
    expect(menu()).toBe(null)
  })

  it('opens on the first entry, the same links in order, as menu items', () => {
    width(390)
    mount(page())
    click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(toggle().getAttribute('aria-controls')).toBe(menu()?.id)
    expect(menu()?.getAttribute('role')).toBe('menu')
    expect(menu()?.getAttribute('aria-label')).toBe('Actions')
    expect(texts('[role="menuitem"]')).toEqual(actions.map((a) => a.label))
    expect(all('[role="menuitem"]').map((a) => a.getAttribute('href'))).toEqual(
      actions.map((a) => a.href),
    )
    expect(focused()).toBe('Ouvrir une demande')
  })

  it('moves with the arrows, Home and End, and wraps', () => {
    width(390)
    mount(page())
    click(toggle())
    key('ArrowDown')
    expect(focused()).toBe('Refuser')
    key('End')
    expect(focused()).toBe('Simuler')
    key('ArrowDown')
    expect(focused()).toBe('Ouvrir une demande')
    key('ArrowUp')
    expect(focused()).toBe('Simuler')
    key('Home')
    expect(focused()).toBe('Ouvrir une demande')
  })

  it('Down on the button opens on the first entry; the entries leave the Tab order', () => {
    width(390)
    mount(page())
    act(() => toggle().focus())
    expect(key('ArrowDown').defaultPrevented).toBe(true)
    expect(focused()).toBe('Ouvrir une demande')
    expect(all('[role="menuitem"]').map((e) => e.tabIndex)).toEqual([-1, -1, -1])
  })

  it('an entry chosen gives the focus back to « Actions »', () => {
    width(390)
    mount(page())
    click(toggle())
    click(all('[role="menuitem"]')[2] as HTMLElement)
    expect(menu()).toBe(null)
    expect(document.activeElement === toggle()).toBe(true)
  })

  it('Up on the button opens on the last entry; Escape closes and gives the focus back', () => {
    width(390)
    mount(page())
    act(() => toggle().focus())
    expect(key('ArrowUp').defaultPrevented).toBe(true)
    expect(focused()).toBe('Simuler')
    expect(key('Escape').defaultPrevented).toBe(true)
    expect(menu()).toBe(null)
    expect(document.activeElement === toggle()).toBe(true)
  })

  it('closes on Tab, on a press outside, and on an entry chosen', () => {
    width(390)
    mount(page())
    click(toggle())
    key('Tab')
    expect(menu()).toBe(null)
    click(toggle())
    click(q('#ailleurs'))
    expect(menu()).toBe(null)
    click(toggle())
    click(all('[role="menuitem"]')[1] as HTMLElement)
    expect(menu()).toBe(null)
  })

  it('hangs its menu from the button: its end edge, or its start edge on the start half', () => {
    width(390)
    mount(page())
    const at = (left: number) => {
      const wrapper = q('.iv-pageactions__fold') as HTMLElement
      wrapper.getBoundingClientRect = () =>
        ({ left, right: left + 92, width: 92, top: 0, bottom: 32, height: 32 }) as DOMRect
    }
    at(282)
    click(toggle())
    expect(menu()?.classList.contains('iv-pageactions__menu--start')).toBe(false)
    click(toggle())
    at(16)
    click(toggle())
    expect(menu()?.classList.contains('iv-pageactions__menu--start')).toBe(true)
    // Right to left, the start half is on the right.
    click(toggle())
    document.documentElement.style.direction = 'rtl'
    try {
      at(282)
      click(toggle())
      expect(menu()?.classList.contains('iv-pageactions__menu--start')).toBe(true)
    } finally {
      document.documentElement.style.direction = ''
    }
  })

  it('widened past 600 px while open: the row is back, nothing stays open', () => {
    width(390)
    mount(page())
    click(toggle())
    width(1280)
    // happy-dom misses the first `change` of a query that matched when subscribed
    // (docs/pitfalls/2026-11-30-happy-dom-media-change.md): a render reads the width again.
    act(() => root?.render(page()))
    expect(menu()).toBe(null)
    expect(texts('.iv-pageactions > a')).toEqual(actions.map((a) => a.label))
    // Narrowed again, the menu does not come back open by itself.
    width(390)
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(menu()).toBe(null)
  })

  it('Escape pressed elsewhere closes the menu and leaves the focus where it is', () => {
    width(390)
    mount(page())
    click(toggle())
    const away = q('#ailleurs') as HTMLElement
    act(() => away.focus())
    expect(key('Escape', away).defaultPrevented).toBe(false)
    expect(menu()).toBe(null)
    expect(document.activeElement === away).toBe(true)
  })

  it('an Escape already handled (a dialog above) leaves the menu open', () => {
    width(390)
    mount(page())
    click(toggle())
    const handled = (event: KeyboardEvent) => event.preventDefault()
    const wrapper = q('.iv-pageactions') as HTMLElement
    wrapper.addEventListener('keydown', handled)
    key('Escape')
    wrapper.removeEventListener('keydown', handled)
    expect(menu()).not.toBe(null)
  })

  it('draws nothing with no action', () => {
    for (const px of [390, 1280]) {
      width(px)
      mount(<PageActions actions={[]} locale="fr" />)
      expect(`${px}:${q('.iv-pageactions') === null}`).toBe(`${px}:true`)
      act(() => root?.unmount())
      root = undefined
    }
  })
})

// A stand-in for `next/link`: what it is given shows on the element.
function Link({ scroll, ...props }: { scroll?: boolean } & React.ComponentProps<'a'>) {
  return <a data-scroll={scroll === undefined ? 'unset' : String(scroll)} {...props} />
}

describe('PageActions with « Autres actions » (D3 v111 `BO-21-papier-390-actions`)', () => {
  const head = [
    { label: 'Ouvrir une demande', href: '#demande', icon: 'send' as const, scroll: false },
  ]
  const more = [
    { label: 'Saisir pour le compte de', href: '#saisir', unavailable: 'Bulletin papier déposé' },
    { label: 'Enregistrer une signature papier', href: '#papier', scroll: false },
    { label: 'Reprendre la main', href: '#reprendre' },
    'separator' as const,
    { label: 'Annuler', href: '#annuler', danger: true },
  ]
  const page = () => <PageActions actions={head} more={more} linkAs={Link} locale="fr" />
  const toggles = () => all('.iv-pageactions__toggle')
  const items = () => all('[role="menuitem"]')
  const names = () => items().map((e) => e.querySelector('.iv-menu__text')?.firstChild?.textContent)

  it('from 600 px: the row, then an « Autres actions » menu button; no icon in the row', () => {
    width(1280)
    mount(page())
    expect(texts('.iv-pageactions > a')).toEqual(['Ouvrir une demande'])
    expect(q('.iv-pageactions > a')?.getAttribute('data-scroll')).toBe('false')
    expect(q('.iv-pageactions > a .iv-i')).toBe(null)
    expect(toggles().map((t) => t.textContent)).toEqual(['Autres actions'])
    click(toggles()[0] as HTMLElement)
    expect(q('[role="menu"]')?.getAttribute('aria-label')).toBe('Autres actions')
    expect(names()).toEqual([
      'Saisir pour le compte de',
      'Enregistrer une signature papier',
      'Reprendre la main',
      'Annuler',
    ])
  })

  it('under 600 px: one « Actions » menu, the head first, then « Autres actions », in order', () => {
    width(390)
    mount(page())
    expect(toggles().map((t) => t.textContent)).toEqual(['Actions'])
    click(toggles()[0] as HTMLElement)
    expect(names()).toEqual([
      'Ouvrir une demande',
      'Saisir pour le compte de',
      'Enregistrer une signature papier',
      'Reprendre la main',
      'Annuler',
    ])
    const list = q('[role="menu"]') as HTMLElement
    expect([...list.children].map((li) => li.getAttribute('role'))).toEqual([
      'none',
      'none',
      'none',
      'none',
      'separator',
      'none',
    ])
    // The icon in the menu; the link keeps what it was given.
    expect(items()[0]?.querySelector('.iv-i') !== null).toBe(true)
    expect(items()[0]?.getAttribute('data-scroll')).toBe('false')
    expect(items()[2]?.getAttribute('data-scroll')).toBe('false')
    expect(items()[3]?.getAttribute('data-scroll')).toBe('unset')
  })

  it('an unavailable entry says why, stays reachable and runs nothing; « Annuler » is marked', () => {
    width(390)
    mount(page())
    click(toggles()[0] as HTMLElement)
    const off = items()[1] as HTMLElement
    expect(off.tagName).toBe('BUTTON')
    expect(off.getAttribute('aria-disabled')).toBe('true')
    expect(off.querySelector('small')?.textContent).toBe('Bulletin papier déposé')
    expect(off.hasAttribute('href')).toBe(false)
    key('ArrowDown')
    expect(document.activeElement === off).toBe(true)
    click(off)
    expect(q('[role="menu"]')).not.toBe(null)
    expect(items()[4]?.classList.contains('is-danger')).toBe(true)
    expect(items()[3]?.classList.contains('is-danger')).toBe(false)
  })

  it('separators alone are no « Autres actions »', () => {
    for (const px of [390, 1280]) {
      width(px)
      mount(<PageActions actions={[]} more={['separator']} locale="fr" />)
      expect(`${px}:${q('.iv-pageactions') === null}`).toBe(`${px}:true`)
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('with only `more`, the desk draws its menu button alone', () => {
    width(1280)
    mount(<PageActions actions={[]} more={more} locale="fr" />)
    expect(all('.iv-pageactions > a').length).toBe(0)
    expect(toggles().map((t) => t.textContent)).toEqual(['Autres actions'])
  })
})

describe('Dialog as a sheet (under 600 px): the action first', () => {
  const dialog = (wide = true) => (
    <Dialog
      open
      onClose={() => undefined}
      title="Enregistrer une signature papier"
      wide={wide}
      actions={
        <>
          <button type="button" className="iv-button iv-button--tertiary">
            {'Annuler'}
          </button>
          <button type="button" className="iv-button iv-button--primary">
            {'Enregistrer la signature'}
          </button>
        </>
      }
      locale="fr"
    >
      <p>{'Corps'}</p>
    </Dialog>
  )

  it('a wide Dialog at desk width reads « Annuler » then the action', () => {
    width(1280)
    mount(dialog())
    expect(texts('.iv-dialog__actions > button')).toEqual(['Annuler', 'Enregistrer la signature'])
  })

  it('its sheet reads the action then « Annuler », in the document', () => {
    width(390)
    mount(dialog())
    expect(q('.iv-sheet--full')).not.toBe(null)
    expect(texts('.iv-sheet__foot > button')).toEqual(['Enregistrer la signature', 'Annuler'])
  })

  it('turned across 600 px, the same buttons move: the focus stays on its button', () => {
    width(1280)
    mount(dialog())
    const primary = q('.iv-button--primary') as HTMLElement
    act(() => primary.focus())
    width(390)
    expect(texts('.iv-sheet__foot > button')).toEqual(['Enregistrer la signature', 'Annuler'])
    expect(q('.iv-button--primary') === primary).toBe(true)
    expect(document.activeElement === primary).toBe(true)
  })

  it('a small Dialog stays a dialog on a phone, its order unchanged', () => {
    width(390)
    mount(dialog(false))
    expect(q('.iv-sheet')).toBe(null)
    expect(texts('.iv-dialog__actions > button')).toEqual(['Annuler', 'Enregistrer la signature'])
  })
})

describe('CollapsibleWebShell `search` (D3 v109): the phone bar’s search button', () => {
  const shell = (withSearch = true) => (
    <CollapsibleWebShell
      nav={{ label: 'Navigation', groups: [{ items: [{ href: '#f', label: 'File de travail' }] }] }}
      title="Souscription SOUS-2026-00048"
      topActions={
        <button type="button" id="cloche">
          {'Notifications'}
        </button>
      }
      search={
        withSearch
          ? {
              label: 'Rechercher un investisseur',
              field: (
                <SearchField
                  label="Rechercher"
                  aria-label="Rechercher un investisseur"
                  value=""
                  onChange={() => undefined}
                  locale="fr"
                />
              ),
            }
          : undefined
      }
      locale="fr"
    >
      <p>{'Contenu'}</p>
    </CollapsibleWebShell>
  )
  const button = () => q('.iv-webshell__searchbtn')
  const isOpen = () => q('.iv-webshell')?.classList.contains('is-open')

  it('stands before the bar’s other actions, named, closed', () => {
    width(390)
    mount(shell())
    const end = q('.iv-webshell__end')
    expect(end?.firstElementChild === button()).toBe(true)
    expect(end?.lastElementChild?.id).toBe('cloche')
    expect(button()?.getAttribute('aria-label')).toBe('Rechercher un investisseur')
    expect(button()?.getAttribute('aria-haspopup')).toBe('dialog')
    expect(button()?.getAttribute('aria-expanded')).toBe('false')
    expect(button()?.getAttribute('aria-controls')).toBe(q('.iv-sidenav')?.id)
  })

  it('opens the drawer with the focus in the field that heads it; closed, back to it', () => {
    width(390)
    mount(shell())
    click(button())
    expect(isOpen()).toBe(true)
    expect(button()?.getAttribute('aria-expanded')).toBe('true')
    const field = q('.iv-sidenav__search input')
    expect(field).not.toBe(null)
    expect(document.activeElement === field).toBe(true)
    key('Escape')
    expect(isOpen()).toBe(false)
    expect(document.activeElement === button()).toBe(true)
  })

  it('« Menu » still opens on « Fermer le menu », and gives the focus back to « Menu »', () => {
    width(390)
    mount(shell())
    click(q('.iv-webshell__menu'))
    expect(document.activeElement === q('.iv-sidenav__toggle')).toBe(true)
    key('Escape')
    expect(document.activeElement === q('.iv-webshell__menu')).toBe(true)
  })

  it('after « Rechercher », « Menu » opens again on « Fermer le menu », and gets the focus back', () => {
    width(390)
    mount(shell())
    click(button())
    key('Escape')
    expect(document.activeElement === button()).toBe(true)
    click(q('.iv-webshell__menu'))
    expect(document.activeElement === q('.iv-sidenav__toggle')).toBe(true)
    key('Escape')
    expect(document.activeElement === q('.iv-webshell__menu')).toBe(true)
  })

  it('widened past 840 px with the focus in its field: to the field of the bar, not the body', () => {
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
      mount(
        <CollapsibleWebShell
          nav={{ label: 'Navigation', groups: [{ items: [{ href: '#f', label: 'File' }] }] }}
          title="Souscription"
          topActions={<input id="barre" aria-label="Rechercher" />}
          search={{ label: 'Rechercher', field: <input id="tiroir" aria-label="Rechercher" /> }}
          locale="fr"
        >
          <p>{'Contenu'}</p>
        </CollapsibleWebShell>,
      )
      click(button())
      expect(document.activeElement?.id).toBe('tiroir')
      matching = []
      act(() => {
        for (const listener of [...listeners]) listener()
      })
      expect(q('#tiroir')).toBe(null)
      expect(document.activeElement?.id).toBe('barre')
    } finally {
      window.matchMedia = real
    }
  })

  it('widened past 840 px with the focus on « Fermer le menu »: it stays there', () => {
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
      mount(
        <CollapsibleWebShell
          nav={{ label: 'Navigation', groups: [{ items: [{ href: '#f', label: 'File' }] }] }}
          title="Souscription"
          topActions={<input id="barre" aria-label="Rechercher" />}
          search={{ label: 'Rechercher', field: <input id="tiroir" aria-label="Rechercher" /> }}
          locale="fr"
        >
          <p>{'Contenu'}</p>
        </CollapsibleWebShell>,
      )
      click(q('.iv-webshell__menu'))
      const close = q('.iv-sidenav__toggle')
      expect(document.activeElement === close).toBe(true)
      matching = []
      act(() => {
        for (const listener of [...listeners]) listener()
      })
      expect(document.activeElement === close).toBe(true)
    } finally {
      window.matchMedia = real
    }
  })

  it('none at desk width, none without `search`', () => {
    width(1280)
    mount(shell())
    expect(button()).toBe(null)
    expect(q('.iv-sidenav__search')).toBe(null)
    act(() => root?.unmount())
    width(390)
    mount(shell(false))
    expect(button()).toBe(null)
    expect(q('.iv-sidenav__search')).toBe(null)
  })
})

// Design system D0 version 39, in a DOM (happy-dom): PageColumns and its side column that stays in
// view, FieldGrid, the Dialog's stacked body, the wide SignIn, and the PhaseBar's phone form.
// happy-dom does no layout: the side column's height and the window's are given here.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dialogSheetMedia } from './helpers'
import {
  Dialog,
  FieldGrid,
  fieldGridWide,
  PageColumns,
  PhaseBar,
  type Phases,
  SignIn,
  TextField,
} from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mount(node: ReactNode, wrap = '') {
  document.body.innerHTML = `<div class="iv-app${wrap}"></div><button id="outside">x</button>`
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]

/**
 * The side column's height, the window's, and the variables a browser would hold, in px: the kit
 * reads the sticky lengths through a probe whose height is a `var()` chain, resolved here as CSS
 * does, the first declared variable of the chain winning and an undeclared one taking its
 * fallback. `top` and `bottom` declare `--iv-sticky-top` and `--iv-sticky-bottom`, `modal`
 * declares a leftover `--iv-modal-top`, which the kit must not read; left out, a variable is not
 * declared.
 */
function sizes(at: {
  side: number
  window: number
  top?: number
  bottom?: number
  modal?: number
}) {
  const declared = (name: string) =>
    ({ '--iv-sticky-top': at.top, '--iv-sticky-bottom': at.bottom, '--iv-modal-top': at.modal })[
      name
    ]
  const resolve = (value: string): number => {
    const chain = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.*))?\)$/s.exec(value.trim())
    if (chain) {
      const own = declared(chain[1] as string)
      if (own !== undefined) return own
      return chain[2] === undefined ? 0 : resolve(chain[2])
    }
    return /^-?\d+(\.\d+)?px$/.test(value.trim()) ? Number.parseFloat(value) : 0
  }
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.isConnected && this.classList.contains('iv-pagecols__side') ? at.side : 0
  })
  vi.spyOn(window, 'innerHeight', 'get').mockImplementation(() => at.window)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const height = this.style.height ? resolve(this.style.height) : 0
    return { top: 0, bottom: height, height, left: 0, right: 0, width: 0 } as DOMRect
  })
}

describe('PageColumns (D0 v39)', () => {
  it('a main column then a named aside; the widths are the block’s variables', () => {
    mount(
      <PageColumns
        main={<p>{'Fiche'}</p>}
        side={<p>{'Souscrire'}</p>}
        sideLabel="Souscrire à ce fonds"
        sideWidth="420px"
        breakAt="900px"
      />,
    )
    const block = q('.iv-pagecols')
    expect([...block.children].map((child) => `${child.tagName} ${child.className}`)).toEqual([
      'DIV iv-pagecols__main',
      'ASIDE iv-pagecols__side',
    ])
    expect(q('aside').getAttribute('aria-label')).toBe('Souscrire à ce fonds')
    expect(block.style.getPropertyValue('--pagecols-side')).toBe('420px')
    expect(block.style.getPropertyValue('--pagecols-break')).toBe('900px')
  })

  it('`stay`: the side column stays in view only while it fits whole, checked again on resize', () => {
    const at = { side: 500, window: 900 }
    sizes(at)
    mount(<PageColumns stay main={null} side={<p>{'Souscrire'}</p>} />)
    const side = q('aside')
    // 500 + 48 <= 900: it stays.
    expect(side.classList.contains('iv-pagecols__side--stay')).toBe(true)
    // A lower window: 500 + 48 > 540, it scrolls with the page.
    at.window = 540
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(side.classList.contains('iv-pagecols__side--stay')).toBe(false)
    at.window = 548
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(side.classList.contains('iv-pagecols__side--stay')).toBe(true)
  })

  it('`halves`: two equal twins, the second a div, and no width of its own', () => {
    mount(<PageColumns halves sideWidth="420px" sideLabel="X" main={null} side={null} />)
    const block = q('.iv-pagecols')
    expect(block.className).toBe('iv-pagecols iv-pagecols--halves')
    expect(block.lastElementChild?.tagName).toBe('DIV')
    expect(block.lastElementChild?.className).toBe('iv-pagecols__side')
    expect(block.lastElementChild?.hasAttribute('aria-label')).toBe(false)
    expect(document.querySelector('aside')).toBe(null)
    expect(block.style.getPropertyValue('--pagecols-side')).toBe('')
  })

  it('what stays at the top and at the bottom of the window counts against the fit', () => {
    const at = { side: 500, window: 600, top: 0, bottom: 0 }
    sizes(at)
    mount(<PageColumns stay main={null} side={null} />)
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(true)
    // A top bar of 64 px that stays: 548 > 536.
    at.top = 64
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(false)
    // A fixed foot of 64 px instead.
    at.top = 0
    at.bottom = 64
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(false)
  })

  it('the banner never counts: only a declared sticky top does (D0 v46)', () => {
    const at: Parameters<typeof sizes>[0] = { side: 500, window: 560 }
    sizes(at)
    mount(<PageColumns stay main={null} side={null} />)
    // Nothing declared: 548 <= 560.
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(true)
    // A leftover `--iv-modal-top` of 40 px is not read.
    at.modal = 40
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(true)
    // A shell's top bar of 40 px, declared: 548 > 520.
    at.top = 40
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(false)
  })

  it('once gone, the column listens to nothing more', () => {
    let disconnected = 0
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {
          disconnected += 1
        }
      },
    )
    const at = { side: 500, window: 900 }
    sizes(at)
    mount(<PageColumns stay main={null} side={null} />)
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
      ?.get as unknown as { mock: { calls: unknown[] } }
    act(() => root?.unmount())
    root = undefined
    const calls = height.mock.calls.length
    window.dispatchEvent(new Event('resize'))
    expect(height.mock.calls.length).toBe(calls)
    expect(disconnected).toBe(1)
    vi.unstubAllGlobals()
  })

  it('the column growing while the window keeps its size drops `stay`', () => {
    let resized: (() => void) | undefined
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: () => void
        constructor(callback: () => void) {
          this.callback = callback
        }
        observe(node: Element) {
          if (node.classList.contains('iv-pagecols__side')) resized = this.callback
        }
        disconnect() {
          resized = undefined
        }
      },
    )
    const at = { side: 300, window: 600 }
    sizes(at)
    mount(<PageColumns stay main={null} side={null} />)
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(true)
    at.side = 700
    act(() => resized?.())
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(false)
    // Turned into halves, the new column is the one measured, not the one gone.
    at.side = 300
    act(() => root?.render(<PageColumns stay halves main={null} side={null} />))
    expect(q('.iv-pagecols__side').classList.contains('iv-pagecols__side--stay')).toBe(true)
    at.side = 700
    act(() => resized?.())
    expect(q('.iv-pagecols__side').classList.contains('iv-pagecols__side--stay')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('without `stay`, the side column scrolls with the page', () => {
    sizes({ side: 100, window: 900 })
    mount(<PageColumns main={null} side={null} />)
    expect(q('aside').classList.contains('iv-pagecols__side--stay')).toBe(false)
    expect(q('.iv-pagecols').getAttribute('style')).toBe(null)
  })
})

describe('FieldGrid, the stacked Dialog and the wide SignIn (D0 v39)', () => {
  it('FieldGrid holds the fields themselves; a wide one carries the class', () => {
    mount(
      <FieldGrid>
        <input aria-label="Prénom" />
        <input aria-label="Adresse" className={fieldGridWide} />
      </FieldGrid>,
    )
    expect(
      [...q('.iv-fieldgrid').children].map((child) => `${child.tagName} ${child.className}`.trim()),
    ).toEqual(['INPUT', 'INPUT iv-fieldgrid__wide'])
    // A kit field carries the class on its own root, the `.iv-field` whose 420 px cap gives way.
    act(() =>
      root?.render(
        <FieldGrid>
          <TextField label="Prénom" />
          <TextField label="Adresse" className={fieldGridWide} />
        </FieldGrid>,
      ),
    )
    expect([...q('.iv-fieldgrid').children].map((child) => child.className)).toEqual([
      'iv-field',
      'iv-field iv-fieldgrid__wide',
    ])
  })

  it('a stacked Dialog body, as a dialog and as a phone’s sheet', () => {
    mount(
      <Dialog open wide stack onClose={() => undefined} title="Ajouter" actions={null}>
        <p>{'Texte'}</p>
      </Dialog>,
    )
    expect(q('.iv-dialog__body').classList.contains('iv-dialog__body--stack')).toBe(true)
    act(() => root?.unmount())
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === dialogSheetMedia,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
    mount(
      <Dialog open wide stack onClose={() => undefined} title="Ajouter" actions={null}>
        <p>{'Texte'}</p>
      </Dialog>,
    )
    expect(q('.iv-sheet__body').classList.contains('iv-dialog__body--stack')).toBe(true)
  })

  it('a Dialog not stacked keeps its body', () => {
    mount(
      <Dialog open wide onClose={() => undefined} title="Aperçu" actions={null}>
        <p>{'Texte'}</p>
      </Dialog>,
    )
    expect(q('.iv-dialog__body').className).toBe('iv-dialog__body')
  })

  it('the wide SignIn card', () => {
    mount(
      <SignIn wide title="Bienvenue">
        <p>{'Mention'}</p>
      </SignIn>,
    )
    expect(q('form').className).toBe('iv-signin iv-signin--wide')
    act(() => root?.render(<SignIn title="Connexion">{null}</SignIn>))
    expect(q('form').className).toBe('iv-signin')
  })
})

const why =
  'Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.'
const phases: Phases = [
  { name: 'Entité qui souscrit', state: 'done', href: '#entity' },
  { name: 'Dossier de l’entité', state: 'current', href: '#file' },
  { name: 'Engagement', state: 'open', href: '#commitment' },
  { name: 'Signatures', state: 'locked', why },
  { name: 'Acceptation par 1vest', state: 'locked', why: 'Après les signatures.' },
]

function phone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query === dialogSheetMedia,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  )
}

describe('PhaseBar on a phone (D0 v39)', () => {
  it('a closed phase of the list is text with its reason written, nothing to open', () => {
    phone()
    mount(<PhaseBar phases={phases} at={3} />)
    const item = all('.iv-phases__item')[3] as HTMLElement
    const text = item.firstElementChild as HTMLElement
    expect(text.tagName).toBe('DIV')
    expect(text.className).toBe('iv-phase iv-phase--text')
    expect(text.getAttribute('aria-current')).toBe('step')
    expect(text.querySelector('.iv-phase__state')?.textContent).toBe('Pas encore ouverte')
    const reason = item.querySelector('p.iv-phase__why') as HTMLElement
    expect(reason.hidden).toBe(false)
    expect(reason.textContent).toBe(why)
    expect(all('.iv-phases__list [aria-expanded]').length).toBe(0)
    expect(all('.iv-phases__list button').length).toBe(0)
    // The open phases stay links.
    expect(all('.iv-phases__list a.iv-phase').length).toBe(3)
  })

  it('in a compact column too, while the desk keeps the button', () => {
    mount(<PhaseBar phases={phases} at={1} />, ' iv-compact')
    expect(all('.iv-phase--text').length).toBe(2)
    act(() => root?.unmount())
    mount(<PhaseBar phases={phases} at={1} />)
    expect(all('.iv-phase--text').length).toBe(0)
    expect(all('button.iv-phase[aria-expanded]').length).toBe(2)
  })

  it('follows a column that turns compact, and back, while the bar is shown', async () => {
    mount(<PhaseBar phases={phases} at={1} />)
    expect(all('.iv-phase--text').length).toBe(0)
    await act(async () => {
      q('.iv-app').classList.add('iv-compact')
    })
    expect(all('.iv-phase--text').length).toBe(2)
    await act(async () => {
      q('.iv-app').classList.remove('iv-compact')
    })
    expect(all('.iv-phase--text').length).toBe(0)
    expect(all('button.iv-phase[aria-expanded]').length).toBe(2)
    // Gone, the bar no longer watches the classes of the page.
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
    act(() => root?.unmount())
    root = undefined
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('a press outside the open list closes it and leaves the focus; a press inside keeps it', () => {
    phone()
    mount(<PhaseBar phases={phases} at={1} />)
    const toggle = q<HTMLButtonElement>('.iv-phases__toggle')
    act(() => toggle.click())
    expect(q('nav.iv-phases').classList.contains('is-open')).toBe(true)
    // The focus on nothing (a tap does not focus on a phone): the press must leave it there.
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)
    act(() => {
      q('.iv-phase__why').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(q('nav.iv-phases').classList.contains('is-open')).toBe(true)
    act(() => {
      q('#outside').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(q('nav.iv-phases').classList.contains('is-open')).toBe(false)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(document.body)
  })

  it('a reason open at the desk closes when the window turns into a phone’s', () => {
    const listeners = new Set<() => void>()
    let narrow = false
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return narrow && query === dialogSheetMedia
          },
          media: query,
          addEventListener: (_: string, listener: () => void) => listeners.add(listener),
          removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
        }) as unknown as MediaQueryList,
    )
    mount(<PhaseBar phases={phases} at={1} />)
    act(() => q<HTMLButtonElement>('button.iv-phase').click())
    expect(q('button.iv-phase').getAttribute('aria-expanded')).toBe('true')
    const turn = (to: boolean) => {
      narrow = to
      act(() => {
        for (const listener of [...listeners]) listener()
      })
    }
    turn(true)
    turn(false)
    expect(q('button.iv-phase').getAttribute('aria-expanded')).toBe('false')
    expect(all('.iv-phase__why').every((reason) => reason.hidden)).toBe(true)
  })
})

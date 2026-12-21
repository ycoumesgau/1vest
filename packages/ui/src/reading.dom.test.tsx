// Reading without leaving the page (D0 v33, v34), in a DOM (happy-dom): the footer's links open a
// SidePanel, TermHelp explains a word where it is written, the DocumentViewer goes full screen.
// The browser's « Retour » closes a reading modal. happy-dom keeps the focus on an element made
// inert (docs/pitfalls/2026-11-26-happy-dom-inert-focus.md): a browser drops it, as the spy does.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Dialog, Glossary, SidePanel, TermHelp } from './app/feedback'
import { AppFooter } from './app/navigation'
import { DocumentViewer } from './app/viewer'
import { dialogSheetMedia } from './helpers'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const setAttribute = Element.prototype.setAttribute
let back: ReturnType<typeof vi.fn<() => void>>
// A history as a browser keeps it: its entries, the current one, and a popstate after each move
// back, at once, or with `later` a task later, as a browser moves through its history.
let entries: unknown[]
let at: number
let later: boolean
const pushed = () => entries.slice(1, at + 1)
function travel(by: number) {
  const move = () => {
    at += by
    window.dispatchEvent(new PopStateEvent('popstate', { state: entries[at] }))
  }
  if (later) setTimeout(() => act(move), 0)
  else move()
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (name === 'inert' && this.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur()
    setAttribute.call(this, name, value)
  })
  entries = [null]
  at = 0
  later = false
  vi.spyOn(window.history, 'state', 'get').mockImplementation(() => entries[at])
  vi.spyOn(window.history, 'length', 'get').mockImplementation(() => entries.length)
  vi.spyOn(window.history, 'pushState').mockImplementation((next: unknown) => {
    entries = [...entries.slice(0, at + 1), next]
    at = entries.length - 1
  })
  vi.spyOn(window.history, 'replaceState').mockImplementation((next: unknown) => {
    entries[at] = next
  })
  back = vi.fn<() => void>(() => {
    if (at > 0) travel(-1)
  })
  vi.spyOn(window.history, 'back').mockImplementation(back)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  ) as HTMLButtonElement
function key(name: string) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
}
/** The browser's « Retour », pressed by the reader. */
function goBack() {
  act(() => travel(-1))
}

function Legal({ state, size }: { state?: 'ready' | 'loading' | 'failed'; size?: 'wide' }) {
  const [open, setOpen] = useState<string | undefined>()
  const [retried, setRetried] = useState(0)
  return (
    <>
      <AppFooter
        hrefs={{ legal: '#legal', privacy: '#privacy', accessibility: '#a11y', about: '#about' }}
        onOpen={setOpen}
      />
      <SidePanel
        open={open !== undefined}
        onClose={() => setOpen(undefined)}
        title={open === 'privacy' ? 'Données personnelles' : 'Mentions légales'}
        state={state}
        size={size}
        onRetry={() => setRetried((n) => n + 1)}
        back="Revenir à mon dossier"
      >
        <p>{'Le texte.'}</p>
        <button type="button" onClick={() => setOpen('privacy')}>
          {'Données personnelles'}
        </button>
      </SidePanel>
      <output id="retried">{retried}</output>
    </>
  )
}
const footerLink = (label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>('.iv-appfooter a')].find(
    (a) => a.textContent === label,
  ) as HTMLAnchorElement
function clickLink(link: HTMLAnchorElement, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
  act(() => {
    link.dispatchEvent(event)
  })
  return event
}

function Titled() {
  const [page, setPage] = useState('Mentions légales')
  return (
    <SidePanel open onClose={() => undefined} title={<span>{page}</span>}>
      <button type="button" onClick={() => setPage('Données personnelles')}>
        {'Aller'}
      </button>
    </SidePanel>
  )
}

describe('AppFooter and SidePanel (D0 v33)', () => {
  it.each([
    [undefined, 'iv-sidepanel is-entering'],
    ['wide', 'iv-sidepanel iv-sidepanel--wide is-entering'],
  ] as const)(
    'its width (D0 v70 and v72: 560 or 720 px; the narrow one is FormPanel): %s',
    (size, className) => {
      mount(<Legal size={size} />)
      act(() => footerLink('Mentions légales').click())
      expect(q('.iv-scrim--side > .iv-sidepanel')?.className).toBe(className)
    },
  )

  it('a legal link opens its text over the page, the focus on the title, and keeps its address', () => {
    mount(<Legal />)
    const link = footerLink('Mentions légales')
    act(() => link.focus())
    const event = clickLink(link)
    expect(event.defaultPrevented).toBe(true)
    expect(link.getAttribute('href')).toBe('#legal')
    const panel = q('.iv-scrim--modal.iv-scrim--side > .iv-sidepanel') as HTMLElement
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('true')
    const title = q('.iv-sidepanel__title') as HTMLElement
    expect(panel.getAttribute('aria-labelledby')).toBe(title.id)
    expect(document.activeElement).toBe(title)
    expect(title.getAttribute('tabindex')).toBe('-1')
    expect(q('.iv-sidepanel__body')?.getAttribute('tabindex')).toBe('0')
    expect(q('.iv-sidepanel__foot')?.textContent).toBe('Revenir à mon dossier')
    // The page behind is held: the footer is inert.
    expect(q('.iv-appfooter')?.hasAttribute('inert')).toBe(true)
  })

  it('a click with a modifier, or another button, follows the address', () => {
    mount(<Legal />)
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ]) {
      const event = clickLink(footerLink('Mentions légales'), init)
      expect(event.defaultPrevented).toBe(false)
      expect(q('.iv-sidepanel')).toBe(null)
    }
  })

  it('Escape, « Fermer » and the foot close it and give the focus back to the link', () => {
    for (const close of [
      () => key('Escape'),
      () => act(() => button('Fermer').click()),
      () => act(() => button('Revenir à mon dossier').click()),
    ]) {
      mount(<Legal />)
      const link = footerLink('Mentions légales')
      act(() => link.focus())
      clickLink(link)
      close()
      expect(q('.iv-sidepanel')).toBe(null)
      expect(document.activeElement).toBe(link)
      // Closed another way, it takes its history entry off: the history is as it was.
      expect(back).toHaveBeenCalledTimes(1)
      expect(pushed()).toEqual([])
      act(() => root?.unmount())
      root = undefined
      back.mockClear()
    }
  })

  it('the browser’s « Retour » closes it without leaving the page', () => {
    mount(<Legal />)
    clickLink(footerLink('Mentions légales'))
    expect(pushed().length).toBe(1)
    goBack()
    expect(q('.iv-sidepanel')).toBe(null)
    expect(back).not.toHaveBeenCalled()
    expect(q('.iv-appfooter')).not.toBe(null)
  })

  it('a link to another legal page replaces the content and takes the focus to the new title', () => {
    mount(<Legal />)
    clickLink(footerLink('Mentions légales'))
    const inner = [...document.querySelectorAll<HTMLButtonElement>('.iv-sidepanel button')].find(
      (b) => b.textContent === 'Données personnelles',
    ) as HTMLButtonElement
    act(() => inner.focus())
    act(() => inner.click())
    const title = q('.iv-sidepanel__title') as HTMLElement
    expect(title.textContent).toBe('Données personnelles')
    expect(document.activeElement).toBe(title)
  })

  it('a new title given as an element takes the focus too', () => {
    mount(<Titled />)
    act(() => button('Aller').focus())
    act(() => button('Aller').click())
    expect(q('.iv-sidepanel__title')?.textContent).toBe('Données personnelles')
    expect(document.activeElement).toBe(q('.iv-sidepanel__title'))
  })

  it('loading says so, and a text that fails offers « Réessayer » with the return', () => {
    mount(<Legal state="loading" />)
    clickLink(footerLink('Mentions légales'))
    const wait = q('.iv-sidepanel__wait') as HTMLElement
    expect(wait.getAttribute('role')).toBe('status')
    expect(wait.textContent).toBe('Chargement du texte')
    expect(document.querySelectorAll('.iv-sidepanel__wait .iv-skeleton').length).toBe(5)
    act(() => root?.unmount())
    mount(<Legal state="failed" />)
    clickLink(footerLink('Mentions légales'))
    const error = q('.iv-sidepanel__error') as HTMLElement
    expect(error.getAttribute('role')).toBe('alert')
    expect(error.querySelector('p')?.textContent).toBe('Ce texte n’a pas pu être affiché.')
    act(() => button('Réessayer').click())
    expect(q('#retried')?.textContent).toBe('1')
    expect(q('.iv-sidepanel__foot')?.textContent).toBe('Revenir à mon dossier')
  })

  it('out of a journey, the foot’s button is « Fermer »; the lexicon scrolls to the term asked', () => {
    const into: Element[] = []
    const real = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      into.push(this)
    }
    onTestFinished(() => {
      Element.prototype.scrollIntoView = real
    })
    mount(
      <SidePanel open onClose={() => undefined} title="Lexique">
        <Glossary
          terms={[
            { key: 'a', term: 'Appel de fonds', definition: 'Une demande.' },
            { key: 'c', term: 'Centralisation', definition: 'Une date.' },
          ]}
          target="c"
        />
      </SidePanel>,
    )
    expect(q('.iv-sidepanel__foot')?.textContent).toBe('Fermer')
    const marked = document.querySelectorAll('.iv-glossary > div.is-target')
    expect(marked.length).toBe(1)
    expect(marked[0]?.querySelector('dt')?.textContent).toBe('Centralisation')
    expect(marked[0]?.querySelector('dt')?.getAttribute('tabindex')).toBe('-1')
    expect(into).toEqual([marked[0]?.querySelector('dt')])
  })

  it('a click another script already handled is left alone', () => {
    mount(<Legal />)
    const handled = (event: Event) => event.preventDefault()
    document.addEventListener('click', handled, true)
    try {
      clickLink(footerLink('Mentions légales'))
      expect(q('.iv-sidepanel')).toBe(null)
    } finally {
      document.removeEventListener('click', handled, true)
    }
  })
})

/** Two reading panels: B over A, or A handing over to B in one click. */
function Two() {
  const [a, setA] = useState(false)
  const [b, setB] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setA(true)}>
        {'Ouvrir A'}
      </button>
      <SidePanel open={a} onClose={() => setA(false)} title="Mentions légales">
        <button type="button" onClick={() => setB(true)}>
          {'Ouvrir B'}
        </button>
        <button
          type="button"
          onClick={() => {
            setA(false)
            setB(true)
          }}
        >
          {'Passer à B'}
        </button>
      </SidePanel>
      <SidePanel open={b} onClose={() => setB(false)} title="Lexique">
        <p>{'Les mots.'}</p>
      </SidePanel>
    </>
  )
}
const titles = () =>
  [...document.querySelectorAll('.iv-sidepanel__title')].map((title) => title.textContent)

describe('The history of the reading modals', () => {
  it('« Retour » closes the panel on top only, then the one under it', () => {
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    act(() => button('Ouvrir B').click())
    expect(titles()).toEqual(['Mentions légales', 'Lexique'])
    expect(pushed().length).toBe(2)
    goBack()
    expect(titles()).toEqual(['Mentions légales'])
    goBack()
    expect(titles()).toEqual([])
    expect(back).not.toHaveBeenCalled()
  })

  it('a panel closed for another opened in the same click stays open once the browser has gone back', async () => {
    later = true
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    act(() => button('Passer à B').click())
    expect(back).toHaveBeenCalledTimes(1)
    await act(() => new Promise((done) => setTimeout(done, 5)))
    expect(titles()).toEqual(['Lexique'])
    // Its own entry, added once the browser had taken A's off: no entry of A is left behind.
    expect(entries.length).toBe(2)
    expect(pushed().length).toBe(1)
    goBack()
    await act(() => new Promise((done) => setTimeout(done, 5)))
    expect(titles()).toEqual([])
  })

  it('a link followed from inside the panel is not undone when the page goes', () => {
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    // A framework's link adds the next page's entry, without the panel's mark.
    act(() => window.history.pushState({ page: 'next' }, ''))
    act(() => root?.unmount())
    root = undefined
    expect(back).not.toHaveBeenCalled()
  })

  it('a link to an anchor, forward in the history, does not close the panel', () => {
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    const before = window.location.href
    act(() => {
      window.history.pushState(null, '', '#reclamations')
      window.location.hash = '#reclamations'
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    })
    expect(titles()).toEqual(['Mentions légales'])
    window.location.hash = new URL(before).hash
  })

  it('a page replaced from inside the panel is not undone when the page goes', () => {
    const before = window.location.hash
    onTestFinished(() => {
      window.location.hash = before
    })
    window.location.hash = '#b'
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    // A framework's replace: the same length, another address, without the panel's mark.
    act(() => window.history.replaceState({ page: 'c' }, ''))
    window.location.hash = '#c'
    act(() => root?.unmount())
    root = undefined
    expect(back).not.toHaveBeenCalled()
  })

  it('a jump back past the panel to another page closes it, and leaves that page alone', () => {
    const before = window.location.hash
    onTestFinished(() => {
      window.location.hash = before
    })
    window.location.hash = '#a'
    act(() => window.history.pushState({ page: 'b' }, ''))
    window.location.hash = '#b'
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    // The browser's history menu: two entries back, to page a.
    act(() => {
      at = 0
      window.location.hash = '#a'
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    })
    expect(titles()).toEqual([])
    act(() => root?.unmount())
    root = undefined
    expect(back).not.toHaveBeenCalled()
  })

  it('a modal whose own Back never arrives does not hold the next one for good', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    // A history that does not move when asked.
    back.mockImplementation(() => undefined)
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    key('Escape')
    expect(back).toHaveBeenCalledTimes(1)
    act(() => button('Ouvrir A').click())
    expect(entries.length).toBe(2)
    act(() => vi.advanceTimersByTime(1000))
    expect(entries.length).toBe(3)
    goBack()
    expect(titles()).toEqual([])
  })

  it('a modal closed again while waiting for the Back before it adds no entry', async () => {
    later = true
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    act(() => button('Passer à B').click())
    key('Escape')
    expect(titles()).toEqual([])
    await act(() => new Promise((done) => setTimeout(done, 5)))
    expect(entries.length).toBe(2)
    expect(pushed()).toEqual([])
  })

  it('closed after a framework rewrote its entry, the panel still takes the entry off', () => {
    mount(<Two />)
    act(() => button('Ouvrir A').click())
    act(() => window.history.replaceState({ refreshed: true }, ''))
    key('Escape')
    expect(titles()).toEqual([])
    expect(back).toHaveBeenCalledTimes(1)
    expect(pushed()).toEqual([])
  })
})

function Term({ handlers = true }: { handlers?: boolean }) {
  const [asked, setAsked] = useState('')
  return (
    <>
      <p>
        {'Vos parts seront émises à la prochaine '}
        <TermHelp
          term="Centralisation"
          definition="Date limite des ordres."
          here="chaque jeudi à 12 h."
          onLexicon={handlers ? () => setAsked('lexique') : undefined}
          onAsk={handlers ? () => setAsked('assistante') : undefined}
        >
          {'centralisation'}
        </TermHelp>
        {'.'}
      </p>
      <button type="button" id="elsewhere">
        {'Ailleurs'}
      </button>
      <output id="asked">{asked}</output>
    </>
  )
}
const word = () => q<HTMLButtonElement>('.iv-term__word') as HTMLButtonElement
const shown = () => q('.iv-term__pop:not([hidden])') !== null

function Lexicon() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <TermHelp term="Centralisation" definition="Date limite." onLexicon={() => setOpen(true)}>
        {'centralisation'}
      </TermHelp>
      <SidePanel open={open} onClose={() => setOpen(false)} title="Lexique">
        <p>{'Les mots.'}</p>
      </SidePanel>
    </>
  )
}

describe('TermHelp (D0 v33)', () => {
  it('the word is a button named « mot, définition », and a click opens the definition under it', () => {
    mount(<Term />)
    expect(word().getAttribute('type')).toBe('button')
    expect(word().textContent).toBe('centralisation, définition')
    expect(word().querySelector('.iv-sr')?.textContent).toBe(', définition')
    expect(word().getAttribute('aria-expanded')).toBe('false')
    // Closed, the definition is in the page, hidden, and the word names it (D0's preview).
    expect(shown()).toBe(false)
    const pop = q('.iv-term__pop') as HTMLElement
    expect(pop.hidden).toBe(true)
    expect(word().getAttribute('aria-controls')).toBe(pop.id)
    act(() => word().focus())
    act(() => word().click())
    expect(word().getAttribute('aria-expanded')).toBe('true')
    expect(pop.hidden).toBe(false)
    expect(q('.iv-term__pop')).toBe(pop)
    expect(pop.getAttribute('role')).toBe('group')
    expect(q(`#${CSS.escape(pop.getAttribute('aria-labelledby') ?? '')}`)?.textContent).toBe(
      'Centralisation',
    )
    expect(pop.querySelector('.iv-term__def')?.textContent).toBe('Date limite des ordres.')
    expect(pop.querySelector('.iv-term__here')?.textContent).toBe(
      'Pour ce fonds : chaque jeudi à 12 h.',
    )
    // The definition follows the word, in the same paragraph, and the focus stays on the word.
    expect(word().nextElementSibling).toBe(pop)
    expect(document.activeElement).toBe(word())
  })

  it('Escape closes and keeps the focus on the word; a click elsewhere or the focus leaving closes', () => {
    mount(<Term />)
    act(() => word().focus())
    act(() => word().click())
    key('Escape')
    expect(shown()).toBe(false)
    expect(document.activeElement).toBe(word())
    // From an action of the definition, Escape brings the focus back to the word.
    act(() => word().click())
    act(() => button('Voir le lexique').focus())
    key('Escape')
    expect(shown()).toBe(false)
    expect(document.activeElement).toBe(word())
    act(() => word().click())
    act(() => {
      q('#elsewhere')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(shown()).toBe(false)
    act(() => word().click())
    act(() => q<HTMLButtonElement>('#elsewhere')?.focus())
    expect(shown()).toBe(false)
  })

  it('a click inside the definition keeps it; its actions close it and run', () => {
    mount(<Term />)
    act(() => word().click())
    act(() => {
      q('.iv-term__def')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(shown()).toBe(true)
    act(() => button('Voir le lexique').click())
    expect(shown()).toBe(false)
    expect(q('#asked')?.textContent).toBe('lexique')
    act(() => word().click())
    act(() => button('Demander à l’assistante').click())
    expect(q('#asked')?.textContent).toBe('assistante')
  })

  it('« Voir le lexique » opens a panel that gives the focus back to the word on closing', () => {
    mount(<Lexicon />)
    act(() => word().focus())
    act(() => word().click())
    act(() => button('Voir le lexique').focus())
    act(() => button('Voir le lexique').click())
    expect(document.activeElement).toBe(q('.iv-sidepanel__title'))
    key('Escape')
    expect(q('.iv-sidepanel')).toBe(null)
    expect(document.activeElement).toBe(word())
  })

  it('the definition goes above the word, or ends on it, when the window lacks room', () => {
    const rect = Element.prototype.getBoundingClientRect
    onTestFinished(() => {
      Element.prototype.getBoundingClientRect = rect
    })
    // The word low and on the right of a window of 1 024 by 768: the definition under it would
    // cross both edges.
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const box = this.classList.contains('iv-term__pop')
        ? { top: 700, bottom: 900, left: 900, right: 1260, height: 200 }
        : this.classList.contains('iv-term__word')
          ? { top: 680, bottom: 700, left: 900, right: 990, height: 20 }
          : { top: 0, bottom: 0, left: 0, right: 0, height: 0 }
      return {
        ...box,
        x: box.left,
        y: box.top,
        width: box.right - box.left,
        toJSON: () => box,
      } as DOMRect
    }
    mount(<Term />)
    act(() => word().click())
    const pop = q('.iv-term__pop') as HTMLElement
    expect(pop.classList.contains('iv-term__pop--up')).toBe(true)
    expect(pop.classList.contains('iv-term__pop--end')).toBe(true)
    // Closing (D0 v35), it fades where it was; hidden, its place is forgotten.
    animated()
    act(() => word().click())
    expect(pop.classList.contains('is-leaving')).toBe(true)
    expect(pop.classList.contains('iv-term__pop--up')).toBe(true)
    expect(pop.classList.contains('iv-term__pop--end')).toBe(true)
    animationEnd(pop)
    expect(pop.hidden).toBe(true)
    expect(pop.classList.contains('iv-term__pop--up')).toBe(false)
  })

  it('without the handlers, no actions', () => {
    mount(<Term handlers={false} />)
    act(() => word().click())
    expect(q('.iv-term__actions')).toBe(null)
  })

  it('under 600 px, the definition opens in a sheet named by the term', () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === dialogSheetMedia,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia
    try {
      mount(<Term />)
      expect(word().hasAttribute('aria-controls')).toBe(false)
      act(() => word().click())
      expect(q('.iv-term__pop')).toBe(null)
      const sheet = q('.iv-scrim--modal .iv-sheet') as HTMLElement
      expect(sheet.getAttribute('role')).toBe('dialog')
      expect(sheet.querySelector('h2')?.textContent).toBe('Centralisation')
      expect(sheet.querySelector('p.iv-term__def')?.textContent).toBe('Date limite des ordres.')
      expect(sheet.querySelector('.iv-term__actions')?.textContent).toBe(
        'Voir le lexiqueDemander à l’assistante',
      )
      key('Escape')
      expect(q('.iv-sheet')).toBe(null)
      expect(word().getAttribute('aria-expanded')).toBe('false')
    } finally {
      window.matchMedia = real
    }
  })
})

function Viewer(props: {
  state?: 'ready' | 'loading' | 'failed'
  fullscreen?: boolean
  page?: number
  onPage?: (page: number) => void
}) {
  return (
    <DocumentViewer
      title="Document d’informations clés"
      meta="PDF · 3 pages"
      pages={3}
      onDownload={() => undefined}
      onClose={() => undefined}
      foot={<button type="button">{'Continuer'}</button>}
      {...props}
    />
  )
}

describe('DocumentViewer in full screen (D0 v34)', () => {
  it('« Plein écran » sits between « Télécharger » and « Fermer », once the document is shown', () => {
    mount(<Viewer />)
    const tools = [...document.querySelectorAll('.iv-docviewer__group:last-child button')].map(
      (b) => b.getAttribute('aria-label'),
    )
    expect(tools).toEqual(['Télécharger le document', 'Plein écran', 'Fermer le document'])
    expect(button('Plein écran').classList.contains('iv-docviewer__fullbtn')).toBe(true)
    for (const state of ['loading', 'failed'] as const) {
      act(() => root?.render(<Viewer state={state} />))
      expect(q('.iv-docviewer__fullbtn')).toBe(null)
    }
    act(() => root?.render(<Viewer fullscreen={false} />))
    expect(q('.iv-docviewer__fullbtn')).toBe(null)
  })

  it('opens the same viewer in a modal, without the foot, at the page the reader was on', () => {
    const scrolled: Element[] = []
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (this: Element) {
      scrolled.push(this)
    })
    mount(<Viewer />)
    act(() => button('Page suivante').click())
    scrolled.length = 0
    act(() => button('Plein écran').click())
    const full = q('.iv-scrim--modal.iv-scrim--viewer > .iv-docviewer--full') as HTMLElement
    expect(full.getAttribute('role')).toBe('dialog')
    expect(full.getAttribute('aria-modal')).toBe('true')
    // Named by its own title, inside the modal.
    const name = q(`#${CSS.escape(full.getAttribute('aria-labelledby') ?? '')}`) as HTMLElement
    expect(full.contains(name)).toBe(true)
    expect(name.textContent).toBe('Document d’informations clés')
    // The stage in the modal is scrolled to the page the reader was on.
    expect(scrolled).toEqual([full.querySelector('.iv-docviewer__stage')])
    expect(full.querySelector('.iv-docviewer__page')?.textContent).toBe('Page 2 sur 3')
    expect(full.querySelector('.iv-docviewer__foot')).toBe(null)
    expect(full.querySelector('[aria-label="Fermer le document"]')).toBe(null)
    expect(full.contains(document.activeElement)).toBe(true)
    // The viewer in the page stays behind, held.
    expect(q('.iv-docviewer:not(.iv-docviewer--full)')?.hasAttribute('inert')).toBe(true)
    // Its zoom still acts, in the modal.
    act(() => (full.querySelector('[aria-label="Agrandir"]') as HTMLButtonElement).click())
    expect(full.querySelector('.iv-docviewer__zoom')?.textContent).toBe('125 %')
    // Leaving scrolls the stage in the page to that page again.
    scrolled.length = 0
    act(() => button('Quitter le plein écran').click())
    expect(scrolled).toEqual([q('.iv-docviewer__stage')])
  })

  it('in full screen, a scroll of the page’s own viewer underneath does not move the page', () => {
    mount(<Viewer />)
    act(() => button('Plein écran').click())
    const full = q('.iv-docviewer--full') as HTMLElement
    const own = q('.iv-docviewer:not(.iv-docviewer--full) .iv-docviewer__stage') as HTMLElement
    act(() => {
      own.dispatchEvent(new Event('scroll'))
    })
    expect(full.querySelector('.iv-docviewer__page')?.textContent).toBe('Page 1 sur 3')
  })

  // A consumer that follows the page (INV-55's documents to sign): its answers can come after the
  // reader scrolled on, or back (a scroll is no discrete event: an answer's effect waits).
  it('the pages it said, answered late by its consumer, are followed, never scrolled back to', () => {
    const scrolled: Element[] = []
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (this: Element) {
      scrolled.push(this)
    })
    const told: number[] = []
    const onPage = (page: number) => told.push(page)
    const play = (moves: string[]) => {
      told.length = 0
      mount(<Viewer page={1} onPage={onPage} />)
      // Opened at its page: that one scroll is the mount's.
      scrolled.length = 0
      const stage = q('.iv-docviewer__stage') as HTMLElement
      const sheets = [...document.querySelectorAll<HTMLElement>('.iv-docviewer__sheet')]
      for (const move of moves) {
        const n = Number(move.slice(1))
        if (move[0] === 's') {
          // The reader scrolls to page n: the sheets above it gone up.
          sheets.forEach((sheet, i) => {
            const top = (i + 1 - n) * 200
            sheet.getBoundingClientRect = () => ({ top, bottom: top + 200 }) as DOMRect
          })
          act(() => {
            stage.dispatchEvent(new Event('scroll'))
          })
        } else act(() => root?.render(<Viewer page={n} onPage={onPage} />))
      }
      return [scrolled.length, [...told], q('.iv-docviewer__page')?.textContent]
    }
    // s: the reader scrolls to a page; a: the consumer renders a page (its answer, or its own).
    const table: [string[], [number, number[], string]][] = [
      // On to 3, both answers late: followed.
      [
        ['s2', 's3', 'a2', 'a3'],
        [0, [2, 3], 'Page 3 sur 3'],
      ],
      // Answered, then asked again by the consumer: its own page, scrolled to.
      [
        ['s2', 's3', 'a2', 'a3', 'a2'],
        [1, [2, 3], 'Page 2 sur 3'],
      ],
      // Back to 2 while the answer for 3 is on its way: said again, and nothing scrolls.
      [
        ['s2', 'a2', 's3', 's2', 'a3', 'a2'],
        [0, [2, 3, 2], 'Page 2 sur 3'],
      ],
      // On and back before any answer: each answer in turn, none scrolls.
      [
        ['s2', 's3', 's2', 'a2', 'a3', 'a2'],
        [0, [2, 3, 2], 'Page 2 sur 3'],
      ],
      // The consumer's own page while answers are due: scrolled to, and those answers forgotten.
      [
        ['s2', 'a2', 's3', 'a1', 'a3'],
        [2, [2, 3], 'Page 3 sur 3'],
      ],
    ]
    for (const [moves, expected] of table) {
      expect([moves.join(' '), ...play(moves)]).toEqual([moves.join(' '), ...expected])
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('a document that loads again leaves full screen, and its stage takes the focus', () => {
    mount(<Viewer />)
    act(() => button('Plein écran').click())
    act(() => root?.render(<Viewer state="loading" />))
    expect(q('.iv-docviewer--full')).toBe(null)
    expect(document.activeElement).toBe(q('.iv-docviewer__stage'))
    expect(pushed()).toEqual([])
  })

  it('in full screen, « + », « - », Page down and Page up act on the document', () => {
    mount(<Viewer />)
    act(() => button('Plein écran').click())
    const full = q('.iv-docviewer--full') as HTMLElement
    expect(full.contains(document.activeElement)).toBe(true)
    key('+')
    expect(full.querySelector('.iv-docviewer__zoom')?.textContent).toBe('125\u00a0%')
    key('-')
    expect(full.querySelector('.iv-docviewer__zoom')?.textContent).toBe('100\u00a0%')
    key('PageDown')
    expect(full.querySelector('.iv-docviewer__page')?.textContent).toBe('Page 2 sur 3')
    key('PageUp')
    expect(full.querySelector('.iv-docviewer__page')?.textContent).toBe('Page 1 sur 3')
  })

  it('« Quitter le plein écran », Escape or « Retour » leave it, and the focus goes back to « Plein écran »', () => {
    for (const leave of [
      () => act(() => button('Quitter le plein écran').click()),
      () => key('Escape'),
      () => goBack(),
    ]) {
      mount(<Viewer />)
      act(() => button('Plein écran').click())
      expect(pushed().length).toBe(1)
      leave()
      expect(q('.iv-docviewer--full')).toBe(null)
      expect(document.activeElement).toBe(q('.iv-docviewer__fullbtn'))
      expect(pushed()).toEqual([])
      act(() => root?.unmount())
      root = undefined
    }
  })
})

/** The sheet's animations, as a browser runs them: an element `.is-leaving` has one. */
function animated(rule = true) {
  const real = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = real(element, pseudo)
    // A browser computes `none` for an element with no animation (happy-dom gives '').
    const animation = rule && element.classList.contains('is-leaving') ? 'iv-fade-out' : 'none'
    return new Proxy(style, {
      get: (target, name) => {
        if (name === 'animationName') return animation
        const value = Reflect.get(target, name)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
}
function animationEnd(node: Element) {
  act(() => {
    node.dispatchEvent(new Event('animationend', { bubbles: true }))
  })
}
const phoneMedia = ((query: string) => ({
  matches: query === dialogSheetMedia,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia

function Reading({
  wide = true,
  fullscreen,
  state,
  onClose,
  start = true,
  read,
  whileOpen,
}: {
  wide?: boolean
  fullscreen?: boolean
  state?: 'ready' | 'loading' | 'failed'
  onClose?: () => void
  start?: boolean
  /** The next step's body, in place of the document. */
  read?: boolean
  /** The viewer is mounted only while the Dialog is open. */
  whileOpen?: boolean
}) {
  const [open, setOpen] = useState(start)
  const [signed, setSigned] = useState(0)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {'Ouvrir'}
      </button>
      <Dialog
        open={open}
        onClose={() => {
          onClose?.()
          setOpen(false)
        }}
        title="Lisez le document avant de signer"
        wide={wide}
        actions={
          <button type="button" onClick={() => setSigned((n) => n + 1)}>
            {'J’ai lu, continuer'}
          </button>
        }
      >
        {read ? (
          <p>{'Étape suivante'}</p>
        ) : (
          (!whileOpen || open) && <Viewer fullscreen={fullscreen} state={state} />
        )}
      </Dialog>
      <output id="signed">{signed}</output>
    </>
  )
}

describe('The grown Dialog (D0 v35)', () => {
  it('« Plein écran » grows the Dialog, never a second modal; the same button brings it back', () => {
    const scrolled: Element[] = []
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (this: Element) {
      scrolled.push(this)
    })
    mount(<Reading />)
    act(() => button('Page suivante').click())
    const grow = button('Plein écran')
    act(() => grow.focus())
    scrolled.length = 0
    act(() => grow.click())
    const dialog = q('.iv-dialog') as HTMLElement
    expect(dialog.className).toBe('iv-dialog iv-dialog--wide iv-dialog--full is-entering')
    expect(q('.iv-scrim--modal')?.classList.contains('iv-scrim--viewer')).toBe(true)
    expect(document.querySelectorAll('.iv-scrim--modal').length).toBe(1)
    expect(q('.iv-docviewer--full')).toBe(null)
    expect(pushed()).toEqual([])
    // The same element, renamed, keeps the focus; the page in view stays in view.
    expect(button('Quitter le plein écran')).toBe(grow)
    expect(
      Boolean(grow.querySelector('.iv-i')?.getAttribute('style')?.includes('fullscreen-exit')),
    ).toBe(true)
    expect(document.activeElement).toBe(grow)
    expect(scrolled).toEqual([q('.iv-docviewer__stage')])
    expect(q('.iv-docviewer__page')?.textContent).toBe('Page 2 sur 3')
    // The head and the actions stay, active.
    expect(dialog.querySelector('.iv-dialog__head [aria-label="Fermer"]')).not.toBe(null)
    act(() => button('J’ai lu, continuer').click())
    expect(q('#signed')?.textContent).toBe('1')
    scrolled.length = 0
    act(() => grow.click())
    expect(dialog.className).toBe('iv-dialog iv-dialog--wide')
    expect(q('.iv-scrim--modal')?.classList.contains('iv-scrim--viewer')).toBe(false)
    expect(button('Plein écran')).toBe(grow)
    expect(document.activeElement).toBe(grow)
    expect(scrolled).toEqual([q('.iv-docviewer__stage')])
  })

  it('Escape first brings the grown Dialog back to its size, a second closes it', () => {
    const closed = vi.fn()
    mount(<Reading onClose={closed} />)
    act(() => button('Plein écran').click())
    key('Escape')
    expect(closed).not.toHaveBeenCalled()
    expect(q('.iv-dialog')?.classList.contains('iv-dialog--full')).toBe(false)
    key('Escape')
    expect(closed).toHaveBeenCalledTimes(1)
    expect(q('.iv-dialog')).toBe(null)
  })

  it('closed while grown, it fades, lets the page go at once, and opens again at its size', () => {
    animated()
    mount(<Reading start={false} />)
    act(() => button('Ouvrir').focus())
    act(() => button('Ouvrir').click())
    act(() => button('Plein écran').click())
    act(() => button('Fermer').click())
    const dialog = q('.iv-dialog') as HTMLElement
    expect(dialog.classList.contains('is-leaving')).toBe(true)
    expect(dialog.classList.contains('is-entering')).toBe(false)
    expect(q('.iv-scrim--modal')?.hasAttribute('inert')).toBe(true)
    expect(document.documentElement.classList.contains('iv-scroll-lock')).toBe(false)
    expect(document.activeElement).toBe(button('Ouvrir'))
    // An animation inside it is not its own.
    animationEnd(dialog.querySelector('.iv-docviewer') as Element)
    expect(q('.iv-dialog')).toBe(dialog)
    animationEnd(dialog)
    expect(q('.iv-dialog')).toBe(null)
    act(() => button('Ouvrir').click())
    expect(q('.iv-dialog')?.className).toBe('iv-dialog iv-dialog--wide')
  })

  it('closed at its size, it goes at once; should the end never come, it goes after 400 ms', () => {
    animated()
    mount(<Reading />)
    act(() => button('Fermer').click())
    expect(q('.iv-dialog')).toBe(null)
    vi.useFakeTimers()
    try {
      act(() => button('Ouvrir').click())
      act(() => button('Plein écran').click())
      act(() => button('Fermer').click())
      act(() => vi.advanceTimersByTime(399))
      expect(q('.iv-dialog')).not.toBe(null)
      act(() => vi.advanceTimersByTime(1))
      expect(q('.iv-dialog')).toBe(null)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a document that loads again brings the Dialog back to its size', () => {
    mount(<Reading />)
    act(() => button('Plein écran').focus())
    act(() => button('Plein écran').click())
    act(() => root?.render(<Reading state="loading" />))
    expect(q('.iv-dialog')?.classList.contains('iv-dialog--full')).toBe(false)
    expect(document.activeElement).toBe(q('.iv-docviewer__stage'))
  })

  it('closed while grown and opened again during its fade, it opens at its size', () => {
    animated()
    mount(<Reading />)
    act(() => button('Plein écran').click())
    act(() => button('Fermer').click())
    expect(q('.iv-dialog')?.classList.contains('is-leaving')).toBe(true)
    act(() => button('Ouvrir').click())
    expect(q('.iv-dialog')?.className).toBe('iv-dialog iv-dialog--wide')
    expect(q('.iv-scrim--modal')?.hasAttribute('inert')).toBe(false)
  })

  it('closed while grown with a body that goes with it, it keeps its form for its fade', () => {
    animated()
    mount(<Reading whileOpen />)
    act(() => button('Plein écran').click())
    act(() => button('Fermer').click())
    const dialog = q('.iv-dialog') as HTMLElement
    expect(dialog.className).toBe('iv-dialog iv-dialog--wide iv-dialog--full is-leaving')
    expect(q('.iv-scrim--modal')?.classList.contains('iv-scrim--viewer')).toBe(true)
    animationEnd(dialog)
    expect(q('.iv-dialog')).toBe(null)
  })

  it('an animation cancelled ends the leave', () => {
    animated()
    mount(<Reading />)
    act(() => button('Plein écran').click())
    act(() => button('Fermer').click())
    const dialog = q('.iv-dialog') as HTMLElement
    act(() => {
      dialog.dispatchEvent(new Event('animationcancel', { bubbles: true }))
    })
    expect(q('.iv-dialog')).toBe(null)
  })

  it('its body replaced by the next step, the Dialog comes back to its size', () => {
    mount(<Reading />)
    act(() => button('Plein écran').click())
    expect(q('.iv-dialog')?.classList.contains('iv-dialog--full')).toBe(true)
    act(() => root?.render(<Reading read />))
    expect(q('.iv-dialog')?.className).toBe('iv-dialog iv-dialog--wide')
  })

  it('a click on the scrim of a grown Dialog brings it back to its size, as Escape does', () => {
    const closed = vi.fn()
    mount(<Reading onClose={closed} />)
    act(() => button('Plein écran').click())
    const scrim = q('.iv-scrim--modal') as HTMLElement
    const press = () =>
      act(() => {
        scrim.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      })
    press()
    expect(closed).not.toHaveBeenCalled()
    expect(q('.iv-dialog')?.className).toBe('iv-dialog iv-dialog--wide')
    press()
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('grown, then a sheet under 600 px, then back on a desk: it is back at its size', () => {
    const real = window.matchMedia
    let phone = false
    const listeners = new Set<() => void>()
    window.matchMedia = ((query: string) => ({
      get matches() {
        return phone && query === dialogSheetMedia
      },
      media: query,
      addEventListener: (_: string, change: () => void) => listeners.add(change),
      removeEventListener: (_: string, change: () => void) => listeners.delete(change),
    })) as unknown as typeof window.matchMedia
    const turn = (to: boolean) =>
      act(() => {
        phone = to
        for (const change of listeners) change()
      })
    try {
      mount(<Reading />)
      act(() => button('Plein écran').click())
      turn(true)
      expect(q('.iv-sheet--full')).not.toBe(null)
      turn(false)
      expect(q('.iv-dialog')?.className).toBe('iv-dialog iv-dialog--wide')
    } finally {
      window.matchMedia = real
    }
  })

  it('no button in a Dialog that cannot grow: a narrow one, a sheet, or when left out', () => {
    mount(<Reading wide={false} />)
    expect(q('.iv-docviewer__fullbtn')).toBe(null)
    act(() => root?.render(<Reading fullscreen={false} />))
    expect(q('.iv-docviewer__fullbtn')).toBe(null)
    act(() => root?.unmount())
    const real = window.matchMedia
    window.matchMedia = phoneMedia
    try {
      mount(<Reading />)
      expect(q('.iv-sheet--full')).not.toBe(null)
      expect(q('.iv-docviewer__fullbtn')).toBe(null)
    } finally {
      window.matchMedia = real
    }
  })
})

describe('Leaving with an animation (D0 v35)', () => {
  it('with no leave rule (the sheet not loaded), the SidePanel goes at once', () => {
    animated(false)
    mount(<Legal />)
    act(() => footerLink('Mentions légales').click())
    act(() => button('Revenir à mon dossier').click())
    expect(q('.iv-sidepanel')).toBe(null)
    expect(q('.iv-scrim--side')).toBe(null)
  })

  it('the SidePanel goes back the way it came and its scrim fades, then both go', () => {
    animated()
    mount(<Legal />)
    act(() => footerLink('Mentions légales').focus())
    act(() => footerLink('Mentions légales').click())
    act(() => button('Revenir à mon dossier').click())
    const panel = q('.iv-sidepanel') as HTMLElement
    const scrim = q('.iv-scrim--side') as HTMLElement
    expect(panel.className).toBe('iv-sidepanel is-leaving')
    expect(scrim.className).toBe('iv-scrim iv-scrim--modal iv-scrim--side is-leaving')
    expect(scrim.hasAttribute('inert')).toBe(true)
    // The page is let go at once: the focus is back on the link, the page no longer inert.
    expect(document.activeElement).toBe(footerLink('Mentions légales'))
    expect(q('.iv-appfooter')?.closest('[inert]')).toBe(null)
    animationEnd(panel.querySelector('.iv-sidepanel__body') as Element)
    expect(q('.iv-sidepanel')).toBe(panel)
    animationEnd(panel)
    expect(q('.iv-sidepanel')).toBe(null)
    expect(q('.iv-scrim--side')).toBe(null)
  })

  it('opened again while it leaves, the SidePanel stays and comes back', () => {
    animated()
    mount(<Legal />)
    act(() => footerLink('Mentions légales').click())
    act(() => button('Revenir à mon dossier').click())
    const panel = q('.iv-sidepanel') as HTMLElement
    act(() => footerLink('Mentions légales').click())
    expect(q('.iv-sidepanel')).toBe(panel)
    expect(panel.className).toBe('iv-sidepanel is-entering')
    expect(q('.iv-scrim--side')?.hasAttribute('inert')).toBe(false)
  })

  it('the full-screen viewer fades, then goes', () => {
    animated()
    mount(<Viewer />)
    act(() => button('Plein écran').click())
    act(() => button('Quitter le plein écran').click())
    const full = q('.iv-docviewer--full') as HTMLElement
    expect(full.className).toBe('iv-docviewer iv-docviewer--full is-leaving')
    expect(q('.iv-scrim--viewer')?.hasAttribute('inert')).toBe(true)
    expect(document.activeElement).toBe(q('.iv-docviewer__fullbtn'))
    animationEnd(full)
    expect(q('.iv-docviewer--full')).toBe(null)
  })

  it('a term’s definition fades where it was, then is hidden', () => {
    animated()
    mount(<Term />)
    act(() => word().click())
    const pop = q('.iv-term__pop') as HTMLElement
    act(() => word().click())
    expect(word().getAttribute('aria-expanded')).toBe('false')
    expect(pop.hidden).toBe(false)
    expect(pop.classList.contains('is-leaving')).toBe(true)
    expect(pop.hasAttribute('inert')).toBe(true)
    animationEnd(pop)
    expect(pop.hidden).toBe(true)
    expect(pop.classList.contains('is-leaving')).toBe(false)
  })
})

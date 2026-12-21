// Read before signing (D0 v38), in a DOM (happy-dom): the rows to read, the signature block in two
// steps with its locked gesture, and the viewer in reading required. happy-dom does no layout: the
// stage's sizes and the last sheet's place are given here, as a browser would measure them.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentRow } from './app/content'
import { DocumentViewer } from './app/viewer'
import { SignatureBlock } from './business/subscription'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const setAttribute = Element.prototype.setAttribute

beforeEach(() => {
  // A browser drops the focus from an element made inert; happy-dom keeps it.
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (name === 'inert' && this.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur()
    setAttribute.call(this, name, value)
  })
  vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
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
    (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
  ) as HTMLButtonElement
function key(name: string) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
}
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim()

describe('DocumentRow to read (D0 v38)', () => {
  it('not opened, stopped at a page, read: the line, the badge and the button named with the document', () => {
    const onRead = vi.fn()
    mount(
      <ul>
        <DocumentRow
          title="DIC"
          type="PDF"
          meta="PDF · 3 pages"
          toRead={{ state: 'new', onRead }}
        />
        <DocumentRow
          title="Règlement"
          type="PDF"
          meta="PDF · 48 pages"
          toRead={{ state: 'started', page: 12, pages: 48, onRead }}
        />
        <DocumentRow
          title="Bulletin"
          type="PDF"
          meta="PDF · 6 pages"
          toRead={{ state: 'read', date: '26/11/2026', time: '10:43', onRead }}
        />
      </ul>,
    )
    const rows = [...document.querySelectorAll('li > .iv-docrow')]
    expect(rows.map((row) => row.querySelector('.iv-docrow__meta')?.textContent)).toEqual([
      'PDF · 3 pages',
      'Lecture arrêtée à la page\u00a012 sur\u00a048',
      'Lu le 26/11/2026 à 10:43',
    ])
    expect(rows.map((row) => row.querySelector('.iv-badge')?.textContent ?? '')).toEqual([
      '',
      '',
      'Lu',
    ])
    const buttons = rows.map((row) => row.querySelector('button') as HTMLButtonElement)
    expect(buttons.map((b) => b.textContent)).toEqual(['Lire', 'Reprendre', 'Relire'])
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Lire le document DIC',
      'Reprendre la lecture du document Règlement',
      'Relire le document Bulletin',
    ])
    expect(buttons.map((b) => b.classList.contains('iv-button--tertiary'))).toEqual([
      false,
      false,
      true,
    ])
    // One button per row: the download is in the viewer.
    expect(rows.every((row) => row.querySelectorAll('button, a').length === 1)).toBe(true)
    act(() => buttons[1]?.click())
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('in English, each name starts with the button’s visible label', () => {
    mount(
      <ul>
        {(['new', 'started', 'read'] as const).map((state) => (
          <DocumentRow
            key={state}
            title="KID"
            type="PDF"
            meta="PDF"
            toRead={
              state === 'started'
                ? { state, page: 2, pages: 3, onRead: none }
                : state === 'read'
                  ? { state, date: '26/11/2026', time: '10:43', onRead: none }
                  : { state, onRead: none }
            }
            locale="en"
          />
        ))}
      </ul>,
    )
    const buttons = [...document.querySelectorAll('.iv-docrow button')]
    expect(
      buttons.map((b) => (b.getAttribute('aria-label') ?? '').startsWith(b.textContent ?? '-')),
    ).toEqual([true, true, true])
  })
})

const none = () => undefined
const rows = (
  <DocumentRow
    title="DIC"
    type="PDF"
    meta="PDF · 3 pages"
    toRead={{ state: 'new', onRead: none }}
  />
)

function Block({
  left,
  channel,
  onFirst = none,
  onRequest = none,
  onFallback,
  signing = false,
}: {
  signing?: boolean
  left: number
  channel?: 'email' | 'faceid'
  onFirst?: () => void
  onRequest?: () => void
  onFallback?: () => void
}) {
  return (
    <SignatureBlock
      id="s"
      title="Signer votre bulletin"
      summary={[{ label: 'Montant', value: '20 000 €' }]}
      warning="Risque de perte en capital."
      read={{ rows, left, total: 3, onFirst }}
      request={{ channel, onRequest, hint: 'Valable 10 minutes.', onFallback }}
      code={signing ? { value: '', onChange: none, hint: 'Code envoyé.' } : undefined}
      onSign={signing ? none : undefined}
    />
  )
}

describe('SignatureBlock in two steps (D0 v38)', () => {
  it('while a document is left: step 1 open, the count, the gesture locked and described by it', () => {
    const onFirst = vi.fn()
    const onRequest = vi.fn()
    mount(<Block left={2} onFirst={onFirst} onRequest={onRequest} />)
    const steps = [...document.querySelectorAll('h4.iv-sign__step')]
    expect(steps.map((step) => step.textContent)).toEqual(['1Lisez les documents', '2Signez'])
    expect(steps[0]?.classList.contains('is-done')).toBe(false)
    expect(q('ul.iv-list.iv-list--toread .iv-docrow')).not.toBe(null)
    const count = q('.iv-sign__go > p.iv-sign__count') as HTMLElement
    expect(count.getAttribute('role')).toBe('status')
    expect(count.textContent).toBe('Encore 2\u00a0documents à lire')
    const gesture = q('.iv-sign__go > .iv-button') as HTMLButtonElement
    expect(gesture.textContent).toBe('Recevoir le code par e-mail')
    expect(gesture.classList.contains('is-locked')).toBe(true)
    expect(gesture.getAttribute('aria-disabled')).toBe('true')
    expect(gesture.getAttribute('aria-describedby')).toBe(count.id)
    expect(gesture.querySelector<HTMLElement>('.iv-i')?.style.getPropertyValue('--i')).toBe(
      'var(--iv-icon-lock)',
    )
    expect(q('.iv-sign__hint')).toBe(null)
    // Never mute: a click opens the first document left, and asks for no code.
    act(() => gesture.click())
    expect(onFirst).toHaveBeenCalledTimes(1)
    expect(onRequest).not.toHaveBeenCalled()
    act(() => root?.render(<Block left={1} />))
    expect(text('.iv-sign__count')).toBe('Encore 1 document à lire')
  })

  it('all read: step 1 checked, the count says so, the gesture freed once asks for the code', () => {
    const onRequest = vi.fn()
    mount(<Block left={1} onRequest={onRequest} />)
    act(() => root?.render(<Block left={0} onRequest={onRequest} />))
    const first = q('h4.iv-sign__step') as HTMLElement
    expect(first.classList.contains('is-done')).toBe(true)
    expect(first.querySelector('.iv-sign__num .iv-sr')?.textContent).toBe('1, fait.')
    expect(text('.iv-sign__count')).toBe('Les 3 documents sont lus')
    const gesture = q('.iv-sign__go > .iv-button') as HTMLButtonElement
    expect(gesture.classList.contains('is-locked')).toBe(false)
    expect(gesture.hasAttribute('aria-disabled')).toBe(false)
    expect(gesture.classList.contains('is-unlocked')).toBe(true)
    expect(text('.iv-sign__hint')).toBe('Valable 10 minutes.')
    act(() => gesture.click())
    expect(onRequest).toHaveBeenCalledTimes(1)
    // A block that opens already read carries no halo.
    act(() => root?.unmount())
    mount(<Block left={0} />)
    expect(q('.iv-sign__go > .iv-button')?.classList.contains('is-unlocked')).toBe(false)
  })

  it('while a document is left, neither the code nor « Signer », even if the page passes them', () => {
    mount(<Block left={1} signing />)
    expect(q('.iv-sign__code')).toBe(null)
    expect(button('Signer')).toBe(undefined)
    expect(q('.iv-sign__go .iv-button')?.classList.contains('is-locked')).toBe(true)
    act(() => root?.render(<Block left={0} signing />))
    expect(q('.iv-sign__code')).not.toBe(null)
    expect(button('Signer')).not.toBe(undefined)
    expect(q('.iv-sign__go')).toBe(null)
  })

  it('freed while a reading modal holds the page, the halo waits for the page to be given back', async () => {
    mount(<Block left={1} />)
    const app = q('.iv-app') as HTMLElement
    app.setAttribute('inert', '')
    act(() => root?.render(<Block left={0} />))
    const gesture = () => q('.iv-sign__go > .iv-button') as HTMLElement
    expect(gesture().classList.contains('is-unlocked')).toBe(false)
    await act(async () => {
      app.removeAttribute('inert')
      await Promise.resolve()
    })
    expect(gesture().classList.contains('is-unlocked')).toBe(true)
  })

  it('in the app, Face ID: the face over the gesture, and the code by e-mail once freed', () => {
    const onFallback = vi.fn()
    mount(<Block left={1} channel="faceid" onFallback={onFallback} />)
    const face = q('.iv-sign__go > .iv-sign__face') as HTMLElement
    expect(
      face.querySelector<HTMLElement>('.iv-sign__faceicon .iv-i')?.style.getPropertyValue('--i'),
    ).toBe('var(--iv-icon-face)')
    expect(face.querySelector('.iv-button.is-locked')?.textContent).toBe('Signer avec Face\u00a0ID')
    expect(face.querySelectorAll('.iv-button').length).toBe(1)
    act(() => root?.render(<Block left={0} channel="faceid" onFallback={onFallback} />))
    const fallback = q('.iv-sign__face .iv-button--tertiary') as HTMLButtonElement
    expect(fallback.textContent).toBe('Recevoir un code par e-mail')
    act(() => fallback.click())
    expect(onFallback).toHaveBeenCalledTimes(1)
  })
})

/** The stage and the last sheet as a browser measures them; `bottom` is the last sheet's. */
function layout(at: { scrollHeight: number; clientHeight: number; bottom: () => number }) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('iv-docviewer__stage') ? at.clientHeight : 0
  })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('iv-docviewer__stage') ? at.scrollHeight : 0
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const sheets = this.parentElement?.querySelectorAll('.iv-docviewer__sheet')
    const last = this.classList.contains('iv-docviewer__sheet') && sheets?.[sheets.length - 1]
    const bottom = this.classList.contains('iv-docviewer__stage')
      ? at.clientHeight
      : last === this
        ? at.bottom()
        : 0
    return { top: 0, left: 0, right: 0, bottom, width: 0, height: bottom, x: 0, y: 0 } as DOMRect
  })
  vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(none)
}

function Reader({
  left = 2,
  pages = 3,
  onNext = none,
  onClose = none,
  onReadSpy = none,
  start = 1,
  state,
}: {
  start?: number
  state?: 'loading' | 'ready'
  left?: number
  pages?: number
  onNext?: () => void
  onClose?: () => void
  onReadSpy?: () => void
}) {
  const [at, setAt] = useState<{ date: string; time: string } | undefined>()
  const [page, setPage] = useState(start)
  return (
    <DocumentViewer
      state={state}
      title="Règlement du fonds"
      meta="PDF · 3 pages"
      pages={pages}
      page={page}
      onPage={setPage}
      onDownload={none}
      onClose={onClose}
      read={{
        done: Boolean(at),
        at,
        left: at ? left - 1 : left,
        total: 3,
        onRead: () => {
          onReadSpy()
          setAt({ date: '26/11/2026', time: '10:43' })
        },
        onNext,
      }}
    />
  )
}
function Opener() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {'Lire'}
      </button>
      {open && <Reader onClose={() => setOpen(false)} />}
    </>
  )
}

const stage = () => q('.iv-docviewer--full .iv-docviewer__stage') as HTMLElement
function scroll() {
  act(() => {
    stage().dispatchEvent(new Event('scroll'))
  })
}
const foot = () => q('.iv-docviewer--full .iv-docviewer__foot--read') as HTMLElement
const step = () => foot().querySelector('.iv-button') as HTMLButtonElement

describe('DocumentViewer in reading required (D0 v38)', () => {
  it('opens as the full-screen modal alone, closed by « Fermer le document » or Escape', () => {
    const onClose = vi.fn()
    const onRead = vi.fn()
    // No layout here: a stage with no box shows nothing, so nothing is read.
    mount(<Reader onClose={onClose} onReadSpy={onRead} />)
    expect(onRead).not.toHaveBeenCalled()
    expect(q('.iv-docviewer:not(.iv-docviewer--full)')).toBe(null)
    const full = q('.iv-scrim--modal > .iv-docviewer--full') as HTMLElement
    expect(full.getAttribute('role')).toBe('dialog')
    expect(full.contains(document.activeElement)).toBe(true)
    expect(button('Plein écran')).toBe(undefined)
    expect(button('Quitter le plein écran')).toBe(undefined)
    act(() => button('Fermer le document').click())
    expect(onClose).toHaveBeenCalledTimes(1)
    key('Escape')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('before the end: the page, what to do, and the next step locked, described, moving one page', () => {
    let bottom = 3000
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    const onRead = vi.fn()
    const top: number[] = []
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(
      (options?: ScrollToOptions | number) => {
        if (typeof options === 'object') top.push(options.top ?? -1)
      },
    )
    mount(<Reader onReadSpy={onRead} />)
    const where = foot().querySelector('p.iv-docviewer__where') as HTMLElement
    expect(where.hidden).toBe(false)
    expect(where.textContent).toBe('Page 1 sur 3Lisez jusqu’à la dernière page pour continuer.')
    expect((foot().querySelector('p.iv-docviewer__opened') as HTMLElement).hidden).toBe(true)
    expect(step().textContent).toBe('Document suivant')
    expect(step().classList.contains('is-locked')).toBe(true)
    expect(step().getAttribute('aria-disabled')).toBe('true')
    expect(step().getAttribute('aria-describedby')).toBe(where.id)
    expect(foot().style.getPropertyValue('--read')).toBe('0%')
    act(() => step().click())
    expect(where.querySelector('b')?.textContent).toBe('Page 2 sur 3')
    // One page on, not the end of the document.
    expect(top.includes(3000)).toBe(false)
    expect(onRead).not.toHaveBeenCalled()
    // Scrolled halfway: the line follows; the last page's bottom is not shown yet.
    stage().scrollTop = 1100
    scroll()
    expect(foot().style.getPropertyValue('--read')).toBe('50%')
    expect(onRead).not.toHaveBeenCalled()
    // Its bottom shown: read, once.
    bottom = 800
    stage().scrollTop = 2200
    scroll()
    scroll()
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('read: the date and what is left, said once, the step freed once; « Revenir » after the last', () => {
    let bottom = 3000
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    const onNext = vi.fn()
    mount(<Reader left={2} onNext={onNext} />)
    expect(text('.iv-docviewer__foot--read [role="status"]')).toBe('')
    bottom = 800
    scroll()
    expect((foot().querySelector('.iv-docviewer__where') as HTMLElement).hidden).toBe(true)
    const opened = foot().querySelector('p.iv-docviewer__opened') as HTMLElement
    expect(opened.hidden).toBe(false)
    expect(text('.iv-docviewer__opened')).toBe(
      'Document lu le 26/11/2026 à 10:43. Encore 1 document à lire.',
    )
    expect(text('.iv-docviewer__foot--read [role="status"]')).toBe(
      'Document lu. Encore 1 document à lire.',
    )
    expect(foot().style.getPropertyValue('--read')).toBe('100%')
    expect(step().textContent).toBe('Document suivant')
    expect(step().classList.contains('is-locked')).toBe(false)
    expect(step().hasAttribute('aria-disabled')).toBe(false)
    expect(step().classList.contains('is-unlocked')).toBe(true)
    act(() => step().click())
    expect(onNext).toHaveBeenCalledTimes(1)
    // The last one left.
    act(() => root?.unmount())
    bottom = 3000
    mount(<Reader left={1} />)
    bottom = 800
    scroll()
    expect(text('.iv-docviewer__opened')).toBe(
      'Document lu le 26/11/2026 à 10:43. Les 3 documents sont lus.',
    )
    expect(step().textContent).toBe('Revenir à la signature')
  })

  it('End goes to the bottom of the last page; a document that fits whole is read once shown', () => {
    const top: number[] = []
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => 3000 })
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(
      (options?: ScrollToOptions | number) => {
        if (typeof options === 'object') top.push(options.top ?? -1)
      },
    )
    mount(<Reader />)
    key('End')
    expect(top.at(-1)).toBe(3000)
    act(() => root?.unmount())
    vi.restoreAllMocks()
    vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
    layout({ scrollHeight: 700, clientHeight: 800, bottom: () => 700 })
    const onRead = vi.fn()
    mount(<Reader pages={1} onReadSpy={onRead} />)
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(foot().style.getPropertyValue('--read')).toBe('100%')
  })

  it('read once, even while the page has not recorded it yet', () => {
    let bottom = 3000
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    const onRead = vi.fn()
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={3}
        onDownload={none}
        onClose={none}
        read={{ done: false, left: 1, total: 3, onRead, onNext: none }}
      />,
    )
    bottom = 800
    scroll()
    scroll()
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('a page restored, even the last, is shown from its top and read only by the reader', () => {
    let bottom = 3000
    const top: number[] = []
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(
      (options?: ScrollToOptions | number) => {
        if (typeof options !== 'object') return
        top.push(options.top ?? -1)
        if ((options.top ?? 0) >= 3000) bottom = 800
      },
    )
    const onRead = vi.fn()
    mount(<Reader start={3} onReadSpy={onRead} />)
    expect(text('.iv-docviewer__where b')).toBe('Page 3 sur 3')
    expect(top.includes(3000)).toBe(false)
    expect(onRead).not.toHaveBeenCalled()
    // The reader's own move reads it.
    key('End')
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('read before, shown to its end again: no second reading', () => {
    let bottom = 3000
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    const onRead = vi.fn()
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={3}
        onDownload={none}
        onClose={none}
        read={{
          done: true,
          at: { date: '26/11/2026', time: '10:43' },
          left: 0,
          total: 3,
          onRead,
          onNext: none,
        }}
      />,
    )
    bottom = 800
    scroll()
    expect(onRead).not.toHaveBeenCalled()
  })

  it('the bottom of the last page counts within 4 px of the stage’s bottom, not before', () => {
    let bottom = 805
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => bottom })
    const onRead = vi.fn()
    mount(<Reader onReadSpy={onRead} />)
    scroll()
    expect(onRead).not.toHaveBeenCalled()
    bottom = 804
    scroll()
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('a document that loads first is the modal all along, and shows its pages once ready', () => {
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => 3000 })
    mount(<Reader state="loading" />)
    expect(q('.iv-docviewer--full .iv-docviewer__state')).not.toBe(null)
    act(() => root?.render(<Reader state="ready" />))
    expect(document.querySelectorAll('.iv-docviewer--full .iv-docviewer__sheet').length).toBe(3)
  })

  it('a zoom that makes it fit reads it, and a move that scrolls nothing still counts', () => {
    let bottom = 1300
    layout({ scrollHeight: 1300, clientHeight: 800, bottom: () => bottom })
    const onRead = vi.fn()
    mount(<Reader pages={1} onReadSpy={onRead} />)
    expect(onRead).not.toHaveBeenCalled()
    bottom = 650
    key('-')
    expect(onRead).toHaveBeenCalledTimes(1)
    act(() => root?.unmount())
    bottom = 1300
    const again = vi.fn()
    mount(<Reader pages={1} onReadSpy={again} />)
    // Scrolled to its end with no scroll event: the locked step still reads it.
    bottom = 800
    act(() => step().click())
    expect(again).toHaveBeenCalledTimes(1)
  })

  it('closed, the focus goes back to what opened it', () => {
    mount(<Opener />)
    const lire = button('Lire')
    lire.focus()
    act(() => lire.click())
    expect(q('.iv-docviewer--full')?.contains(document.activeElement)).toBe(true)
    act(() => button('Fermer le document').click())
    expect(document.activeElement).toBe(lire)
  })

  it('loading or failed, the locked step has no page to move to', () => {
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => 3000 })
    for (const state of ['loading', 'failed'] as const) {
      mount(
        <DocumentViewer
          title="DIC"
          meta="PDF"
          pages={3}
          state={state}
          onDownload={none}
          onClose={none}
          read={{ done: false, left: 1, total: 3, onRead: none, onNext: none }}
        />,
      )
      act(() => step().click())
      // Not shown, nothing moved; failed, the foot says the document is not read (D0 v115).
      expect(text('.iv-docviewer__where b')).toBe(
        state === 'failed' ? 'Document non lu' : 'Page 1 sur 3',
      )
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('a document read before opens read: no locked step, no status, no halo', () => {
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => 3000 })
    mount(
      <DocumentViewer
        title="DIC"
        meta="PDF"
        pages={3}
        onDownload={none}
        onClose={none}
        read={{
          done: true,
          at: { date: '26/11/2026', time: '10:43' },
          left: 0,
          total: 3,
          onRead: none,
          onNext: none,
        }}
      />,
    )
    expect(step().classList.contains('is-locked')).toBe(false)
    expect(step().classList.contains('is-unlocked')).toBe(false)
    expect(text('.iv-docviewer__foot--read [role="status"]')).toBe('')
    expect(step().textContent).toBe('Revenir à la signature')
  })
})

describe('DocumentViewer out of reading', () => {
  it('End is not a key of the viewer, and the last page goes to its top', () => {
    const top: number[] = []
    layout({ scrollHeight: 3000, clientHeight: 800, bottom: () => 3000 })
    vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(
      (options?: ScrollToOptions | number) => {
        if (typeof options === 'object') top.push(options.top ?? -1)
      },
    )
    mount(<DocumentViewer title="DIC" meta="PDF" pages={3} onDownload={none} />)
    const stageNode = q('.iv-docviewer__stage') as HTMLElement
    stageNode.focus()
    key('End')
    expect(text('.iv-docviewer__page')).toBe('Page 1 sur 3')
    act(() => button('Page suivante').click())
    act(() => button('Page suivante').click())
    expect(text('.iv-docviewer__page')).toBe('Page 3 sur 3')
    expect(top.includes(3000)).toBe(false)
  })
})

describe('The types of reading', () => {
  it('`read` needs `onClose` on the viewer, and `request` on the block', () => {
    const reading = { done: false, left: 1, total: 1, onRead: none, onNext: none }
    const viewer = () => (
      // @ts-expect-error: a modal to read has no way out without `onClose`.
      <DocumentViewer title="DIC" meta="PDF" pages={1} onDownload={none} read={reading} />
    )
    const block = () => (
      // @ts-expect-error: the count and the lock live beside the gesture, `request`.
      <SignatureBlock
        id="s"
        title="Signer"
        summary={[]}
        warning="R"
        read={{ rows: null, left: 1, total: 1, onFirst: none }}
      />
    )
    expect([typeof viewer, typeof block]).toEqual(['function', 'function'])
  })
})

describe('SignatureBlock as D1 `Signature` draws it', () => {
  it('draws the document, the summary stacked and its note inside, and holds « Signer » to six digits', () => {
    const signed = vi.fn()
    const block = (code: string) => (
      <SignatureBlock
        id="s"
        title="Signer votre bulletin de souscription"
        summary={[{ label: 'Fonds', value: '1vest Capital Europe 3, part A' }]}
        illustration
        stacked
        note="Vos lectures et votre signature sont enregistrées avec leur date et leur heure."
        code={{ value: code, onChange: () => undefined, hint: 'Code envoyé.' }}
        onSign={signed}
        locale="fr"
      />
    )
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => root?.render(block('471')))
    const sign = document.querySelector('.iv-sign')
    expect(Boolean(sign?.firstElementChild?.matches('.iv-illu'))).toBe(true)
    expect(sign?.querySelector('dl')?.className).toBe('iv-kv iv-kv--stacked')
    expect(sign?.lastElementChild?.textContent).toBe(
      'Vos lectures et votre signature sont enregistrées avec leur date et leur heure.',
    )
    const button = () =>
      [...document.querySelectorAll<HTMLButtonElement>('.iv-sign button')].find(
        (b) => b.textContent === 'Signer',
      )
    expect(button()?.getAttribute('aria-disabled')).toBe('true')
    act(() => button()?.click())
    expect(signed).not.toHaveBeenCalled()
    act(() => root?.render(block('471205')))
    expect(button()?.getAttribute('aria-disabled')).toBe(null)
    act(() => button()?.click())
    expect(signed).toHaveBeenCalledTimes(1)
  })
})

describe('SignatureBlock suspended (D1 suite v10 `SignatureRestreinte`, #897)', () => {
  it('keeps step 1 open and puts the box in place of the gesture, the code and « Signer »', () => {
    mount(
      <SignatureBlock
        id="s"
        title="Signer votre bulletin"
        read={{ rows, left: 0, total: 3, onFirst: none }}
        request={{ onRequest: none, hint: 'Valable 10 minutes.' }}
        code={{ value: '', onChange: none, hint: 'Code envoyé.' }}
        onSign={none}
        suspended={<p className="box">{'La signature est suspendue'}</p>}
      />,
    )
    expect(q('ul.iv-list.iv-list--toread .iv-docrow')).not.toBe(null)
    expect(q('.box')?.textContent).toBe('La signature est suspendue')
    expect(q('.iv-sign__go')).toBe(null)
    expect(q('.iv-sign__code')).toBe(null)
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Signer')).toBe(
      false,
    )
  })
  it('offers no code to ask for either', () => {
    mount(
      <SignatureBlock
        id="s"
        title="Signer votre bulletin"
        read={{ rows, left: 0, total: 3, onFirst: none }}
        request={{ onRequest: none, hint: 'Valable 10 minutes.' }}
        suspended={<p className="box">{'La signature est suspendue'}</p>}
      />,
    )
    expect(q('.iv-sign__go')).toBe(null)
    expect(document.body.textContent?.includes('Recevoir le code par e-mail')).toBe(false)
  })
})

// The guide's J1 and J3 name INV-55's way on by these (`SIGN` in core's demo `steps.ts`): with
// none named, the signature page had no bubble (the replay after #1030).
describe('SignatureBlock as the guided journeys point at it', () => {
  const SIGN = '.iv-sign__code ~ .iv-button:not([aria-disabled="true"])'
  const CODE = '.iv-sign__code input'
  const GO = '.iv-sign__go .iv-button'
  const none = () => undefined
  const block = (left: number, code?: string) => (
    <SignatureBlock
      id="s"
      title="Signer"
      summary={[]}
      warning="R"
      read={{ rows: null, left, total: 2, onFirst: none }}
      request={{ onRequest: none }}
      code={code === undefined ? undefined : { value: code, onChange: none, hint: 'Code envoyé.' }}
      onSign={code === undefined ? undefined : none}
    />
  )
  const shown = () => [GO, CODE, SIGN].filter((s) => document.querySelector(s) !== null)
  it('shows « Recevoir le code », then the code, then « Signer » once the code is whole', () => {
    mount(block(1))
    expect(shown()).toEqual([GO])
    act(() => root?.render(block(0, '12')))
    expect(shown()).toEqual([CODE])
    act(() => root?.render(block(0, '123456')))
    expect(shown()).toEqual([CODE, SIGN])
    expect(document.querySelector(SIGN)?.textContent).toBe('Signer')
  })
})

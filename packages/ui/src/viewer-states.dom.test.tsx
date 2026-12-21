// DocumentViewer's states with real pages (D0 v115, D1 v266, #1266), in a DOM (happy-dom): a
// resumed document loading, a page still to draw, a large document, a new try and a second
// failure. happy-dom does no layout: the stage's height and the last sheet's bottom are given.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentViewer, ViewerPage } from './app/viewer'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function mount(node: ReactNode) {
  if (!root) {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
  }
  act(() => root?.render(node))
}
const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim()
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.iv-docviewer__acts button')].find(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement
const none = () => undefined

/** A stage 800 px high, everything inside it: the last sheet's bottom is shown. */
function layout() {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(800)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const bottom = this.classList.contains('iv-docviewer__stage') ? 800 : 700
    return { top: 0, left: 0, right: 0, bottom, width: 0, height: bottom, x: 0, y: 0 } as DOMRect
  })
  vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(none)
}

const read = (onRead = none) => ({ done: false, left: 2, total: 3, onRead, onNext: none })

describe('DocumentViewer to read, not shown yet (D1 v266, INV-54)', () => {
  it('a resumed document loading keeps where its reading stopped and its share on the bar', () => {
    mount(
      <DocumentViewer
        state="loading"
        title="Règlement du fonds"
        meta="Document 2 sur 3 · PDF · 48 pages"
        pages={48}
        page={12}
        onDownload={none}
        onClose={none}
        read={read()}
      />,
    )
    expect(text('.iv-docviewer__where')).toBe(
      'Lecture arrêtée à la page 12 sur 48La lecture reprend à cette page dès que le document s’affiche.',
    )
    expect(q('.iv-docviewer__foot--read')?.style.getPropertyValue('--read')).toBe('23%')
    expect(q('.iv-docviewer__foot--read .is-locked')).not.toBe(null)
  })

  it('failed, or trying again, the foot says « Document non lu »', () => {
    for (const [state, failures] of [
      ['failed', 1],
      ['loading', 1],
      ['failed', 2],
    ] as const) {
      mount(
        <DocumentViewer
          state={state}
          failures={failures}
          title="Règlement du fonds"
          meta="PDF"
          pages={48}
          page={12}
          onDownload={none}
          onRetry={none}
          onClose={none}
          read={read()}
        />,
      )
      expect(text('.iv-docviewer__where')).toBe(
        'Document non luIl doit s’afficher pour être lu. Le télécharger ne compte pas comme une lecture.',
      )
    }
  })

  it('a page still to draw is not read: the bottom of the last page drawn is', () => {
    layout()
    const onRead = vi.fn()
    const viewer = (last: 'pending' | 'drawn') => (
      <DocumentViewer
        title="Règlement du fonds"
        meta="PDF"
        pages={2}
        onDownload={none}
        onClose={none}
        busy={last === 'pending'}
        read={read(onRead)}
      >
        <ViewerPage n={1} />
        {last === 'pending' ? <ViewerPage n={2} pending={2} /> : <ViewerPage n={2} />}
      </DocumentViewer>
    )
    mount(viewer('pending'))
    const stage = q('.iv-docviewer--full .iv-docviewer__stage') as HTMLElement
    expect(stage.getAttribute('aria-busy')).toBe('true')
    act(() => {
      stage.dispatchEvent(new Event('scroll'))
    })
    expect(onRead).not.toHaveBeenCalled()
    mount(viewer('drawn'))
    expect(stage.getAttribute('aria-busy')).toBe(null)
    act(() => {
      stage.dispatchEvent(new Event('scroll'))
    })
    expect(onRead).toHaveBeenCalledTimes(1)
  })
})

describe('DocumentViewer loading and failing (D0 v115)', () => {
  const viewer = (props: Partial<Omit<Parameters<typeof DocumentViewer>[0], 'read'>>) => (
    <DocumentViewer
      title="Règlement du fonds"
      meta="PDF · 12 pages"
      pages={12}
      onDownload={none}
      onRetry={none}
      {...props}
    />
  )

  it('a large document shows its bar after 2 s with no page, when its size is known', () => {
    vi.useFakeTimers()
    const progress = { loaded: 6_200_000, total: 13_900_000 }
    mount(viewer({ state: 'loading', progress }))
    expect(q('.iv-progress')).toBe(null)
    act(() => vi.advanceTimersByTime(2000))
    const bar = q('.iv-docviewer__load .iv-progress') as HTMLElement
    expect(bar.getAttribute('role')).toBe('progressbar')
    expect(bar.getAttribute('aria-valuetext')).toBe('6,2\u00a0Mo sur 13,9\u00a0Mo')
    expect(text('.iv-docviewer__load small')).toBe('6,2 Mo sur 13,9 Mo · document volumineux')
    // Size unknown: the sentence alone.
    act(() => root?.unmount())
    root = undefined
    mount(viewer({ state: 'loading', progress: { loaded: 6_200_000, total: null } }))
    act(() => vi.advanceTimersByTime(3000))
    expect(q('.iv-progress')).toBe(null)
  })

  it('a new try keeps the focus on its busy button; the second failure gives it to « Télécharger »; pages back, to the stage', () => {
    mount(viewer({ state: 'failed', failures: 1 }))
    const retry = button('Réessayer')
    retry.focus()
    mount(viewer({ state: 'loading', failures: 1 }))
    expect(document.activeElement).toBe(retry)
    expect(retry.textContent).toBe('Nouvel essai…')
    expect(retry.getAttribute('aria-disabled')).toBe('true')
    expect(q('.iv-docviewer__fail')?.getAttribute('role')).toBe('status')
    mount(viewer({ state: 'failed', failures: 2 }))
    expect(document.activeElement).toBe(button('Télécharger'))
    expect(q('.iv-docviewer__fail')?.getAttribute('role')).toBe('alert')
    button('Réessayer').focus()
    mount(viewer({ state: 'loading', failures: 2 }))
    mount(viewer({ state: 'ready', failures: 2 }))
    expect(document.activeElement).toBe(q('.iv-docviewer__stage'))
    expect(q('.iv-docviewer__fail')).toBe(null)
  })
})

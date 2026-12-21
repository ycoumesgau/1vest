// @vitest-environment happy-dom
// The stored documents in the viewer (D2 v213 PAR-visionneuse, D3 BO-41-visionneuse): a title
// opens its document over the page, the viewer reads it from `?voir`, its arrows go through the
// list, a refusal answered by a page is a failure; in the back office, a plain click on a piece's
// link opens the viewer and a click that asks for a tab or a download keeps the browser's way.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentLinks, DocumentOpen, DocumentShelf } from './documents'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let read: ReturnType<typeof vi.fn>

const sheet = (name: string) =>
  new Response('a;b', {
    headers: {
      'content-type': 'text/csv',
      'content-disposition': `attachment; filename="${name}.csv"`,
      'content-length': '2048',
    },
  })

beforeEach(() => {
  read = vi.fn(async (_url: string) => sheet('Relevé'))
  vi.stubGlobal('fetch', read)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

function show(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(async () => {})
}
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const named = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[role="dialog"] button[aria-label="${label}"]`)

describe('DocumentShelf and DocumentOpen', () => {
  const shelf = (
    <DocumentShelf
      documents={[
        { href: '/telecharger/a', title: 'Relevé T3' },
        { href: '/telecharger/b?x=1', title: 'Relevé T4' },
      ]}
      locale="fr"
    >
      <DocumentOpen href="/telecharger/a">{'Relevé T3'}</DocumentOpen>
      <DocumentOpen href="/telecharger/b?x=1">{'Relevé T4'}</DocumentOpen>
    </DocumentShelf>
  )

  it('opens a title over the page, reads it from ?voir and names a file it does not draw', async () => {
    const host = show(shelf)
    const first = host.querySelector<HTMLButtonElement>('[data-doc-open="/telecharger/a"]')
    expect(first?.getAttribute('aria-haspopup')).toBe('dialog')
    await act(async () => first?.click())
    await settle()
    expect(read).toHaveBeenCalledWith('/telecharger/a?voir', { cache: 'no-store' })
    expect(dialog()?.querySelector('.iv-docviewer__title b')?.textContent).toBe('Relevé T3')
    expect(dialog()?.textContent).toContain('1 sur 2')
    expect(dialog()?.textContent).toContain('Un classeur se lit avec le tableur de votre appareil')
    expect(dialog()?.querySelector('.iv-docviewer__where')?.textContent).toContain(
      'Classeur (CSV) · 2 Ko',
    )
    // The arrow reads the next document of the list, with its own query kept.
    await act(async () => named('Document suivant')?.click())
    await settle()
    expect(read).toHaveBeenLastCalledWith('/telecharger/b?x=1&voir', { cache: 'no-store' })
    expect(dialog()?.textContent).toContain('2 sur 2')
  })

  it('says a failure when the file is refused, or answered by a page after a redirect', async () => {
    read.mockImplementationOnce(async () => new Response(null, { status: 404 }))
    const host = show(shelf)
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-doc-open="/telecharger/a"]')?.click(),
    )
    await settle()
    expect(dialog()?.querySelector('[role="alert"]') !== null).toBe(true)
    // « Réessayer » reads it again; this time the portal answered with its sign-in page.
    read.mockImplementationOnce(async () => {
      const page = new Response('<html></html>', { headers: { 'content-type': 'text/html' } })
      Object.defineProperty(page, 'redirected', { value: true })
      return page
    })
    const again = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Réessayer',
    )
    await act(async () => again?.click())
    await settle()
    expect(read).toHaveBeenCalledTimes(2)
    expect(dialog()?.querySelector('[role="alert"]') !== null).toBe(true)
    expect(dialog()?.textContent).not.toContain('Ce fichier ne s’affiche pas')
  })
})

describe('DocumentLinks', () => {
  let prevented: boolean[]
  const keep = (event: MouseEvent) => {
    prevented.push(event.defaultPrevented)
    // No navigation in the test's window.
    event.preventDefault()
  }
  beforeEach(() => {
    prevented = []
    window.addEventListener('click', keep)
  })
  afterEach(() => window.removeEventListener('click', keep))

  const page = () =>
    show(
      <>
        <ul>
          <li>
            <a href="/piece/1">{'Passeport'}</a>
          </li>
          <li>
            <a href="/piece/2" data-title="Justificatif de domicile">
              {'Voir'}
            </a>
          </li>
          <li>
            <a href="/investisseurs/3">{'Fiche'}</a>
          </li>
          <li>
            <a href="/piece/5" data-doc="off">
              {'Hors visionneuse'}
            </a>
          </li>
          <li>
            <a href="/piece/4" download>
              {'Télécharger'}
            </a>
          </li>
        </ul>
        <section role="alertdialog" aria-modal="true" aria-label="Dialogue">
          <a href="/piece/6">{'Dans un dialogue'}</a>
        </section>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click handled before the interceptor */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the same */}
        <span onClick={(e) => e.preventDefault()}>
          <a href="/piece/7">{'Déjà traité'}</a>
        </span>
        <div className="iv-docpanel">
          <a href="/piece/8">{'Dans la visionneuse'}</a>
        </div>
        <DocumentLinks prefixes={['/piece/']} locale="fr" />
      </>,
    )

  it('opens a piece in the viewer, its arrows through the pieces of the same list', async () => {
    const host = page()
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/piece/2"]')?.click())
    await settle()
    expect(prevented).toEqual([true])
    expect(read).toHaveBeenCalledWith('/piece/2?voir', { cache: 'no-store' })
    expect(dialog()?.querySelector('.iv-docviewer__title b')?.textContent).toBe(
      'Justificatif de domicile',
    )
    // The record's link and the download are not pieces of the list.
    expect(dialog()?.textContent).toContain('2 sur 2')
  })

  it('leaves a click for a tab, a download and another address to the browser', async () => {
    const host = page()
    const piece = host.querySelector<HTMLAnchorElement>('a[href="/piece/1"]')
    await act(async () =>
      piece?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
      ),
    )
    await act(async () => host.querySelector<HTMLAnchorElement>('a[download]')?.click())
    await act(async () =>
      host.querySelector<HTMLAnchorElement>('a[href="/investisseurs/3"]')?.click(),
    )
    for (const href of ['/piece/5', '/piece/8', '/piece/7'])
      await act(async () => host.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)?.click())
    await settle()
    // Marked `off`, inside the viewer itself, or already handled: the interceptor stays out.
    expect(prevented).toEqual([false, false, false, false, false, true])
    expect(read).not.toHaveBeenCalled()
    expect(dialog()).toBe(null)
  })

  it('opens a piece from a dialog over it', async () => {
    const host = page()
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/piece/6"]')?.click())
    await settle()
    expect(prevented).toEqual([true])
    expect(read).toHaveBeenCalledWith('/piece/6?voir', { cache: 'no-store' })
    expect(dialog()?.querySelector('.iv-docviewer__title b')?.textContent).toBe('Dans un dialogue')
  })
})

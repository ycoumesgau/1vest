// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// pdf.js does not run in happy-dom: the viewer's reading of a PDF, as it answers once read.
const pdfState = { state: 'ready' as 'loading' | 'ready' | 'failed', pages: 3 }
const asked: (string | null)[] = []
vi.mock('@1vest/portal/pdf', () => ({
  usePdf: (src: string | null) => {
    asked.push(src)
    return {
      pdf: src ? { numPages: pdfState.pages } : null,
      state: pdfState.state,
      retry: () => undefined,
      fail: () => undefined,
    }
  },
  PdfPage: ({ n }: { n: number }) => h('div', { className: 'iv-docviewer__sheet', 'data-n': n }),
}))

const { PieceDoc, PieceGlance, pieceHref } = await import('./piece-preview')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const texts = {
  preview: 'Aperçu de la pièce',
  previewText: 'La pièce s’ouvre avec le bouton en haut à droite.',
}

let root: ReturnType<typeof createRoot> | null = null
let served: () => Response = () => new Response(null, { status: 404 })
const fetched: string[] = []
beforeEach(() => {
  fetched.length = 0
  asked.length = 0
  pdfState.state = 'ready'
  pdfState.pages = 3
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      fetched.push(url)
      return served()
    }),
  )
  URL.createObjectURL = vi.fn(() => 'blob:piece-1')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(async () => await new Promise((r) => setTimeout(r, 0)))
}
const has = (selector: string, text: string) => q(selector)?.textContent?.includes(text) === true
const doc = (documentId: string | undefined, children?: unknown) =>
  h(
    PieceDoc,
    {
      name: 'Pièce d’identité',
      title: 'Pièce d’identité',
      documentId,
      open: h('a', { href: '/piece/x', 'aria-label': 'Ouvrir la pièce en grand' }),
      region: 'Pièce affichée',
      none: 'Pièce pas encore déposée',
      texts,
      locale: 'fr',
    },
    children as never,
  )
const show = async (node: ReturnType<typeof h>) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(node))
  await settle()
}
const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const button = (name: string) => q<HTMLButtonElement>(`button[aria-label="${name}"]`)
const file = (type: string) => () =>
  new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': type } })

describe('BO-41’s piece drawn in the page (D3 `BO-41-piece`)', () => {
  it('reads the piece as the viewer does and draws each page of a PDF, zoomed by « Réduire » and « Agrandir »', async () => {
    served = file('application/pdf')
    await show(doc('d-1'))
    expect(fetched).toEqual(['/piece/d-1?voir'])
    expect(pieceHref('d 1')).toBe('/piece/d%201')
    expect(asked.at(-1)).toBe('blob:piece-1')
    const sheets = document.querySelectorAll('.iv-review__page .bo-piece .iv-docviewer__sheet')
    expect(sheets.length).toBe(3)
    const zoom = () => q('.bo-piece')?.style.getPropertyValue('--bo-piece-zoom')
    expect(zoom()).toBe('1')
    await act(async () => button('Agrandir')?.click())
    expect(zoom()).toBe('1.25')
    for (let i = 0; i < 6; i += 1) await act(async () => button('Agrandir')?.click())
    // A limit keeps the button and its focus, as the viewer's (`aria-disabled`).
    expect([zoom(), button('Agrandir')?.getAttribute('aria-disabled')]).toEqual(['2', 'true'])
    expect(button('Agrandir')?.disabled).toBe(false)
    expect(q('.iv-review__tools [aria-live="polite"]')?.textContent).toBe('200 %')
    for (let i = 0; i < 8; i += 1) await act(async () => button('Réduire')?.click())
    expect([zoom(), button('Réduire')?.getAttribute('aria-disabled')]).toEqual(['0.5', 'true'])
    // « Pivoter » is the image's, as in the viewer.
    expect(button('Pivoter')).toBe(null)
    // The full-screen button stays beside them.
    expect(q('.iv-review__tools a[aria-label="Ouvrir la pièce en grand"]')).not.toBe(null)
  })

  it('shows an image as it is, named by its kind, and turns it a quarter at a time', async () => {
    served = file('image/png')
    await show(doc('d-2'))
    const image = q<HTMLImageElement>('.iv-review__page .bo-piece__image')
    expect([image?.getAttribute('src'), image?.getAttribute('alt')]).toEqual([
      'blob:piece-1',
      'Pièce d’identité',
    ])
    expect(asked.at(-1)).toBe(null)
    await act(async () => button('Pivoter')?.click())
    expect(q<HTMLImageElement>('.bo-piece__image')?.style.rotate).toBe('90deg')
    await act(async () => {
      for (let i = 0; i < 3; i += 1) button('Pivoter')?.click()
    })
    expect(q<HTMLImageElement>('.bo-piece__image')?.style.rotate).toBe('')
  })

  it('keeps the sentence to the full-screen button when the file is refused or cannot be drawn', async () => {
    served = () => new Response(null, { status: 404 })
    await show(doc('d-3'))
    expect(has('.iv-review__page', 'La pièce s’ouvre avec le bouton')).toBe(true)
    expect([q('.bo-piece'), button('Agrandir')]).toEqual([null, null])
    act(() => root?.unmount())
    root = null
    served = file('application/pdf')
    pdfState.state = 'failed'
    await show(doc('d-4'))
    expect(has('.iv-review__page', 'La pièce s’ouvre avec le bouton')).toBe(true)
    expect(button('Agrandir')).toBe(null)
    // A file the page cannot draw (a Word document) sends to the viewer, which offers it to save.
    act(() => root?.unmount())
    root = null
    served = file('application/msword')
    await show(doc('d-4b'))
    expect(has('.iv-review__page', 'La pièce s’ouvre avec le bouton')).toBe(true)
    expect(asked.at(-1)).toBe(null)
  })

  it('says an image the browser could not show as a file it cannot draw', async () => {
    served = file('image/png')
    await show(doc('d-8'))
    await act(async () => {
      q('.bo-piece__image')?.dispatchEvent(new Event('error'))
    })
    expect([q('.bo-piece__image'), button('Pivoter')]).toEqual([null, null])
    expect(has('.iv-review__page', 'La pièce s’ouvre avec le bouton')).toBe(true)
  })

  it('opens another piece at 100 %, unturned, and lets the last one go', async () => {
    served = file('image/png')
    await show(doc('d-9'))
    await act(async () => button('Agrandir')?.click())
    await act(async () => button('Pivoter')?.click())
    expect(q<HTMLImageElement>('.bo-piece__image')?.style.rotate).toBe('90deg')
    await act(async () => root?.render(doc('d-10')))
    await settle()
    expect(fetched).toEqual(['/piece/d-9?voir', '/piece/d-10?voir'])
    expect(URL.revokeObjectURL).toHaveBeenCalled()
    expect(q('.bo-piece')?.style.getPropertyValue('--bo-piece-zoom')).toBe('1')
    expect(q<HTMLImageElement>('.bo-piece__image')?.style.rotate).toBe('')
    // A piece with no file then: no reading kept on the last file.
    asked.length = 0
    await act(async () => root?.render(doc(undefined)))
    await settle()
    expect(asked.filter(Boolean)).toEqual([])
    expect(has('.iv-review__page', 'Pièce pas encore déposée')).toBe(true)
  })

  it('keeps an image turned a quarter inside the column, from its own proportions', async () => {
    served = file('image/png')
    await show(doc('d-11'))
    const image = q<HTMLImageElement>('.bo-piece__image')
    Object.defineProperty(image, 'naturalWidth', { value: 800 })
    Object.defineProperty(image, 'naturalHeight', { value: 500 })
    await act(async () => {
      image?.dispatchEvent(new Event('load'))
    })
    await act(async () => button('Pivoter')?.click())
    // happy-dom drops a `min()` width; the margins that give back the turned height stay.
    const style = q<HTMLImageElement>('.bo-piece__image')?.style
    expect([style?.rotate, style?.marginBlock]).toEqual(['90deg', 'calc(min(100%, 160%) * 0.1875)'])
  })

  it('says it is loading while pdf.js reads the file', async () => {
    served = file('application/pdf')
    pdfState.state = 'loading'
    await show(doc('d-5'))
    expect(q('.iv-review__page .iv-docviewer__state[role="status"]')?.textContent).toBe(
      'Chargement du document…',
    )
    // No tools before there is something to zoom.
    expect([button('Agrandir'), button('Réduire')]).toEqual([null, null])
  })

  it('reads nothing without a piece, nor when a waiver asked takes the region', async () => {
    await show(doc(undefined))
    expect(has('.iv-review__page', 'Pièce pas encore déposée')).toBe(true)
    act(() => root?.unmount())
    root = null
    await show(doc('d-6', h('p', { className: 'waiver' }, 'Dispense demandée')))
    expect(fetched).toEqual([])
    expect(q('.iv-review__page .waiver')?.textContent).toBe('Dispense demandée')
  })
})

describe('BO-21’s « Regarder » panel', () => {
  it('draws the piece under its head, in a region the keyboard scrolls, with no tools', async () => {
    served = file('application/pdf')
    pdfState.pages = 2
    await show(
      h(PieceGlance, {
        documentId: 'd-7',
        title: 'La pièce',
        region: 'Pièce affichée',
        texts,
        locale: 'fr',
      }),
    )
    expect(fetched).toEqual(['/piece/d-7?voir'])
    const glance = q('.bo-piece-glance')
    expect([glance?.getAttribute('role'), glance?.getAttribute('tabindex')]).toEqual([
      'region',
      '0',
    ])
    expect(document.querySelectorAll('.bo-piece-glance .iv-docviewer__sheet').length).toBe(2)
    expect(document.querySelectorAll('button').length).toBe(0)
  })
})

// The viewers' PDF pages (#692): loading while pdf.js reads the file, the PDF's own pages once read,
// failed (never blank sheets) when the file or a page cannot be drawn, « Réessayer » reads it again.
// pdf.js is replaced by a stub (happy-dom).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KidPanel } from './kid-panel'
import { usePdf } from './pdf-pages'
import { Reader } from './reader'
import { Signature, type SignatureTexts } from './signature'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('./journey', () => ({ Journey: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))

type Loading = { promise: Promise<unknown>; destroy: () => Promise<void> }
const getDocument = vi.fn<(args: { url: string }) => Loading>()
const options = vi.hoisted(() => ({ workerPort: null as unknown }))
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: options,
  getDocument: (args: { url: string }) => getDocument(args),
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const drawn = { ok: true, hold: false }

// With `drawn.hold`, each render waits until the test lets it end.
const held: (() => void)[] = []
const page = {
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 848 * scale }),
  render: () => ({
    promise: drawn.hold
      ? new Promise<void>((done) => held.push(done))
      : drawn.ok
        ? Promise.resolve()
        : Promise.reject(new Error('cannot draw')),
    cancel: () => undefined,
  }),
  cleanup: () => undefined,
}
const document3 = { numPages: 3, getPage: vi.fn(async (_n: number) => page) }
// As pdf.js's shared worker: a destroy under way makes a new `getDocument` throw.
const worker = { destroying: false }
const opens = (result: Promise<unknown>): Loading => {
  if (worker.destroying) throw new Error('PDFWorker.create - the worker is being destroyed.')
  return {
    promise: result,
    destroy: () => {
      worker.destroying = true
      return new Promise<void>((done) =>
        setTimeout(() => {
          worker.destroying = false
          done()
        }, 5),
      )
    },
  }
}

beforeEach(() => {
  drawn.ok = true
  drawn.hold = false
  worker.destroying = false
  held.length = 0
  options.workerPort = { terminate: vi.fn() }
  HTMLCanvasElement.prototype.getContext = (() => ({})) as never
  HTMLCanvasElement.prototype.toBlob = (done: BlobCallback) => {
    done(new Blob(['x'], { type: 'image/jpeg' }))
  }
  URL.createObjectURL = () => 'blob:page'
  URL.revokeObjectURL = () => undefined
  // Every sheet is near the view: happy-dom lays nothing out.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private seen: (e: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.seen([{ isIntersecting: true }])
      }
      disconnect() {}
    },
  )
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  getDocument.mockReset()
  document3.getPage.mockClear()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

async function reader() {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <Reader
        id="d1"
        title="Règlement"
        meta="PDF · 3 pages"
        pages={3}
        back="/documents"
        locale="fr"
      />,
    ),
  )
  await settle()
  return host
}

const status = () => document.querySelector('.iv-docviewer__state[role="status"]')
const alert = () => document.querySelector('.iv-docviewer__state[role="alert"]')
const images = () => document.querySelectorAll('img.iv-pdfpage').length
const sheets = () => document.querySelectorAll('.iv-docviewer__sheet').length
const retry = () =>
  [...document.querySelectorAll<HTMLButtonElement>('.iv-docviewer__state button')].find(
    (b) => b.textContent?.trim() === 'Réessayer',
  )

describe('the reader (INV-81)', () => {
  it('reads the portal’s own route of the file, and says it loads, with no sheet, meanwhile', async () => {
    getDocument.mockImplementation(() => opens(new Promise(() => undefined)))
    await reader()
    expect(getDocument.mock.calls[0]?.[0].url).toBe('/documents/d1/fichier')
    expect(status() !== null).toBe(true)
    expect(sheets()).toBe(0)
  })

  it('draws the PDF’s own pages once read', async () => {
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await reader()
    expect(alert() === null).toBe(true)
    expect(images()).toBe(3)
    expect(document3.getPage.mock.calls.map((c) => c[0])).toEqual([1, 2, 3])
  })

  it('says failed, with no sheet, when the file cannot be read; « Réessayer » reads it again', async () => {
    getDocument.mockImplementation(() => opens(Promise.reject(new Error('404'))))
    await reader()
    expect(alert() !== null).toBe(true)
    expect(sheets()).toBe(0)
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await act(async () => retry()?.click())
    await settle()
    expect(getDocument).toHaveBeenCalledTimes(2)
    expect(images()).toBe(3)
  })

  it('draws two pages at a time, the third once one of them ends', async () => {
    drawn.hold = true
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await reader()
    expect(held.length).toBe(2)
    await act(async () => held[0]?.())
    await settle()
    expect([held.length, images()]).toEqual([3, 1])
  })

  it('says failed after its time limit, and ends the worker that does not answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const port = options.workerPort as { terminate: ReturnType<typeof vi.fn> }
      getDocument.mockImplementation(() => opens(new Promise(() => undefined)))
      const host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
      act(() =>
        root?.render(
          <Reader id="d1" title="Règlement" meta="PDF" pages={3} back="/documents" locale="fr" />,
        ),
      )
      await act(async () => vi.advanceTimersByTimeAsync(45_000 - 1))
      expect(alert() === null).toBe(true)
      await act(async () => vi.advanceTimersByTimeAsync(1))
      expect([alert() !== null, port.terminate.mock.calls.length, options.workerPort]).toEqual([
        true,
        1,
        null,
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('says failed when a page cannot be drawn', async () => {
    drawn.ok = false
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await reader()
    expect(alert() !== null).toBe(true)
    expect(images()).toBe(0)
  })
})

describe('INV-81’s reader, its pages arriving and its tries (D0 v115, #1266)', () => {
  const busy = () =>
    document.querySelector('.iv-docviewer__stage')?.getAttribute('aria-busy') ?? null
  const pending = () =>
    [...document.querySelectorAll('.iv-docviewer__sheet--pending')].map((s) => s.textContent)

  it('keeps each page still to draw in its place, named, the stage busy until the last', async () => {
    drawn.hold = true
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await reader()
    expect([pending(), busy()]).toEqual([['Page 1 sur 3', 'Page 2 sur 3', 'Page 3 sur 3'], 'true'])
    await act(async () => held[0]?.())
    await settle()
    expect([images(), pending()]).toEqual([1, ['Page 2 sur 3', 'Page 3 sur 3']])
    await act(async () => held[1]?.())
    await settle()
    await act(async () => held[2]?.())
    await settle()
    expect([images(), pending(), busy()]).toEqual([3, [], null])
  })

  it('keeps « Chargement du document… », « Page – » and its size until a page is drawn', async () => {
    drawn.hold = true
    let loading:
      | (Loading & { onProgress?: (p: { loaded: number; total?: number }) => void })
      | null = null
    getDocument.mockImplementation(() => {
      loading = opens(Promise.resolve(document3))
      return loading
    })
    await reader()
    act(() => loading?.onProgress?.({ loaded: 1_800_000, total: 1_800_000 }))
    expect([
      status()?.textContent,
      document.querySelector('.iv-docviewer__page')?.textContent,
      document.querySelector('.iv-docviewer__title small')?.textContent,
      document.querySelector('.iv-docviewer__stage')?.classList.contains('is-drawing'),
    ]).toEqual(['Chargement du document…', 'Page –', 'PDF · 1,8\u00a0Mo', true])
    await act(async () => held[0]?.())
    await settle()
    expect([
      status(),
      document.querySelector('.iv-docviewer__page')?.textContent,
      document.querySelector('.iv-docviewer__title small')?.textContent,
    ]).toEqual([null, 'Page 1 sur 3', 'PDF · 3 pages'])
  })

  it('draws every page, those out of view after the ones before them, so the stage’s busy ends', async () => {
    // No sheet ever comes near the view.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await reader()
    expect([images(), busy()]).toEqual([3, null])
    expect(document3.getPage.mock.calls.map((c) => c[0])).toEqual([1, 2, 3])
  })

  it('a second failure says so, « Télécharger » first; read at last, the next failure is a first again', async () => {
    getDocument.mockImplementation(() => opens(Promise.reject(new Error('404'))))
    await reader()
    expect(alert()?.querySelector('b')?.textContent).toBe('Le document ne s’affiche pas')
    await act(async () => retry()?.click())
    await settle()
    expect(alert()?.querySelector('b')?.textContent).toBe('Le document ne s’affiche toujours pas')
    const acts = [...(alert()?.querySelectorAll('button') ?? [])].map((b) => b.textContent)
    expect(acts).toEqual(['Télécharger', 'Réessayer'])
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await act(async () => retry()?.click())
    await settle()
    expect([alert() === null, images()]).toEqual([true, 3])
  })

  it('a new try keeps the message, « Nouvel essai… » busy, until the file answers', async () => {
    getDocument.mockImplementation(() => opens(Promise.reject(new Error('404'))))
    await reader()
    getDocument.mockImplementation(() => opens(new Promise(() => undefined)))
    await act(async () => retry()?.click())
    await settle()
    const fail = document.querySelector('.iv-docviewer__fail')
    expect([
      fail?.getAttribute('role'),
      fail?.querySelector('.iv-docviewer__busy')?.textContent,
    ]).toEqual(['status', 'Nouvel essai…'])
  })

  it('a large document shows what came of it after 2 s, from pdf.js’s progress', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let loading:
        | (Loading & { onProgress?: (p: { loaded: number; total?: number }) => void })
        | null = null
      getDocument.mockImplementation(() => {
        loading = opens(new Promise(() => undefined))
        return loading
      })
      const host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
      act(() =>
        root?.render(
          <Reader id="d1" title="Règlement" meta="PDF" pages={3} back="/documents" locale="fr" />,
        ),
      )
      await act(async () => vi.advanceTimersByTimeAsync(10))
      // pdf.js comes by a dynamic import: wait for it on real time, however slow the machine.
      await act(async () => vi.waitFor(() => expect(loading).not.toBe(null)))
      act(() => loading?.onProgress?.({ loaded: 6_200_000, total: 13_900_000 }))
      expect(document.querySelector('.iv-progress')).toBe(null)
      await act(async () => vi.advanceTimersByTimeAsync(2000))
      expect(document.querySelector('.iv-progress')?.getAttribute('aria-valuetext')).toBe(
        '6,2\u00a0Mo sur 13,9\u00a0Mo',
      )
    } finally {
      vi.useRealTimers()
    }
  })
})

function Pages({ src }: { src: string }) {
  const { state } = usePdf(src)
  return <output>{state}</output>
}

describe('moving from one document to the next', () => {
  it('reads the next once the previous is destroyed, never failing it', async () => {
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<Pages src="/a" />))
    await settle()
    act(() => root?.render(<Pages src="/b" />))
    await settle()
    expect([host.textContent, getDocument.mock.calls.map((c) => c[0].url)]).toEqual([
      'ready',
      ['/a', '/b'],
    ])
  })
})

describe('the key information panel (INV-51)', () => {
  const doc = {
    id: 'k1',
    title: 'DIC',
    type: 'PDF',
    meta: 'Février 2026',
    viewerMeta: 'PDF · 3 pages',
    pages: 3,
    kid: true,
    version: '2026-02',
  }
  const panel = async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        <KidPanel
          docs={[doc]}
          opened
          open={vi.fn(async () => ({ ok: true }))}
          facts={null}
          texts={{
            title: 'Informations clés',
            read: 'Lu',
            toRead: 'À lire',
            open: 'Ouvrir',
            given: 'Remis',
            missing: 'Manquant',
            failed: 'Échec',
            risk: 'Risque',
          }}
          locale="fr"
        />,
      ),
    )
    await settle()
  }

  it('shows the KID’s own pages', async () => {
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    await panel()
    expect([getDocument.mock.calls[0]?.[0].url, images()]).toEqual(['/documents/k1/fichier', 3])
  })

  it('says failed, with no sheet, when the KID cannot be read', async () => {
    getDocument.mockImplementation(() => opens(Promise.reject(new Error('404'))))
    await panel()
    expect([alert() !== null, sheets()]).toEqual([true, 0])
  })
})

const TEXTS: SignatureTexts = {
  title: 'Signature',
  signTitle: 'Signer',
  warning: 'Risque',
  caption: { faceid: 'Face ID', android: 'Android' },
  hint: 'Envoyé à {{to}}',
  sent: 'Code envoyé à {{to}}',
  of: '{{n}} sur {{total}} · {{meta}}',
  unavailable: 'Indisponible',
  failed: 'Échec',
  code: { invalid: 'Faux', expired: 'Expiré', attempts: 'Essais', short: 'Court' },
}

async function signature() {
  const read = vi.fn(async (_c: string, _v: string, _p: number, _done: boolean) => ({
    ok: true as const,
  }))
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <Signature
        steps={[]}
        summary={null}
        signSummary={[]}
        docs={[
          {
            key: 'kid',
            version: '1',
            documentId: 'd1',
            title: 'DIC',
            pages: 3,
            page: 0,
            read: null,
            meta: 'PDF · 3 pages',
          },
        ]}
        read={read}
        formHref="/souscrire/o1/bulletin"
        request={vi.fn(async () => ({ ok: true as const }))}
        sign={vi.fn(async () => ({ ok: true as const }))}
        next="/next"
        mask="c•••@exemple.fr"
        texts={TEXTS}
        journey={{} as never}
        locale="fr"
      />,
    ),
  )
  const open = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    /lire/i.test(b.textContent ?? ''),
  )
  await act(async () => open?.click())
  await settle()
  return read
}

describe('the documents to sign (INV-54)', () => {
  it('never shows blank sheets to read and sign when the file cannot be read', async () => {
    getDocument.mockImplementation(() => opens(Promise.reject(new Error('404'))))
    const read = await signature()
    expect(getDocument.mock.calls[0]?.[0].url).toBe('/documents/d1/fichier')
    expect(alert() !== null).toBe(true)
    expect(sheets()).toBe(0)
    expect(read.mock.calls.some((c) => c[3] === true)).toBe(false)
  })

  it('moves on a page at each « Page suivante », to the last (J1’s replay: page 2, ever)', async () => {
    getDocument.mockImplementation(() => opens(Promise.resolve(document3)))
    const read = await signature()
    const next = () => document.querySelector<HTMLElement>('[aria-label="Page suivante"]')
    const where = () => document.querySelector('.iv-docviewer__page')?.textContent
    expect(where()).toBe('Page 1 sur 3')
    await act(async () => next()?.click())
    await settle()
    expect(where()).toBe('Page 2 sur 3')
    await act(async () => next()?.click())
    await settle()
    expect(where()).toBe('Page 3 sur 3')
    // And back: the page in view, though the reading recorded stays the furthest one.
    const previous = () => document.querySelector<HTMLElement>('[aria-label="Page précédente"]')
    await act(async () => previous()?.click())
    await settle()
    expect(where()).toBe('Page 2 sur 3')
    expect(read.mock.calls.map((c) => c[2])).toEqual([2, 3])
  })
})

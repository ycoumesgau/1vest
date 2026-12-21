'use client'

import { type Locale, t } from '@1vest/i18n'
import { fill, formatNumber, ViewerPage } from '@1vest/ui'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The width a page is drawn at, in pixels: the full-screen sheet is 880 px at 100 %, so it stays
 * sharp to about 200 % on a screen of ratio 1.
 */
const DRAWN_WIDTH = 1800
/** A document not read by then is said failed, not left loading. */
export const PDF_TIMEOUT_MS = 45_000

export type PdfState = 'loading' | 'ready' | 'failed'
export type Pdf = {
  pdf: PDFDocumentProxy | null
  /** The viewer's state: loading until pdf.js has read the file, failed if it cannot. */
  state: PdfState
  /** « Réessayer »: reads the file again. */
  retry: () => void
  /** A page that cannot be drawn fails the document: the viewer says so, with « Télécharger ». */
  fail: () => void
  /** A page drawn: the stage is busy until every page is (D0 v115). */
  drawn: (n: number) => void
  /**
   * Whether page `n` is due though not near the view: every page is drawn, in reading order,
   * after those in view (D0 v115), so the stage's « busy » ends.
   */
  due: (n: number) => boolean
  /** What DocumentViewer takes from the reading, besides `state` (D0 v115, #1266). */
  viewer: {
    failures: number
    progress: { loaded: number; total: number | null } | undefined
    busy: boolean
    drawn: boolean
    onRetry: () => void
  }
}

/**
 * The legacy build: the modern one calls `Promise.try` and other recent APIs, absent from an iOS
 * WebView that is not the latest, where a load would hang.
 */
const loadPdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs')

/**
 * pdf.js shares one worker: a document still being destroyed makes the next `getDocument` throw
 * (« the worker is being destroyed »), so a new reading waits for the destroys under way.
 */
let destroying: Promise<unknown> = Promise.resolve()
const destroy = (task: { destroy: () => Promise<void> } | null) => {
  if (task) destroying = Promise.all([destroying, task.destroy().catch(() => undefined)])
}

/** At most two pages drawn at once: a 70-page document read to its end holds memory. */
let drawing = 0
const waiting: (() => void)[] = []
async function turn(): Promise<() => void> {
  while (drawing >= 2) await new Promise<void>((go) => waiting.push(go))
  drawing += 1
  let given = false
  // Safe to call twice: from the drawing's end and from the page's cleanup.
  return () => {
    if (given) return
    given = true
    drawing -= 1
    waiting.shift()?.()
  }
}

/**
 * A worker that never answers keeps its documents' destroys pending forever: past the time
 * limit, it is ended and the next reading starts a new one.
 */
let library: Awaited<ReturnType<typeof loadPdfjs>> | null = null
function dropWorker() {
  const port = library?.GlobalWorkerOptions.workerPort as Worker | null | undefined
  if (!library || !port) return
  port.terminate?.()
  library.GlobalWorkerOptions.workerPort = null
  destroying = Promise.resolve()
}

/** The PDF at `src`, read by pdf.js in the browser (#692). Nothing is read while `src` is null. */
export function usePdf(src: string | null): Pdf {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [state, setState] = useState<PdfState>('loading')
  const [attempt, setAttempt] = useState(0)
  // The failures in a row: the first says « Réessayer », the second « Télécharger » first.
  const [failures, setFailures] = useState(0)
  const [progress, setProgress] = useState<{ loaded: number; total: number | null }>()
  const [drawnPages, setDrawn] = useState<ReadonlySet<number>>(new Set())
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` reads the file again on « Réessayer »
  useEffect(() => {
    if (!src) return
    let gone = false
    let task: { destroy: () => Promise<void> } | null = null
    setPdf(null)
    setState('loading')
    setProgress(undefined)
    setDrawn(new Set())
    const late = setTimeout(() => {
      if (gone) return
      gone = true
      dropWorker()
      setState('failed')
      setFailures((f) => f + 1)
    }, PDF_TIMEOUT_MS)
    ;(async () => {
      try {
        const pdfjs = await loadPdfjs()
        library = pdfjs
        await destroying
        if (gone) return
        if (!pdfjs.GlobalWorkerOptions.workerPort)
          pdfjs.GlobalWorkerOptions.workerPort = new Worker(
            new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url),
            { type: 'module' },
          )
        const loading = pdfjs.getDocument({ url: src })
        task = loading
        // The size, when the server says it: a large document shows what came (D0 v115).
        loading.onProgress = ({ loaded, total }: { loaded: number; total?: number }) => {
          if (!gone) setProgress({ loaded, total: total && total > 0 ? total : null })
        }
        const read = await loading.promise
        if (gone) return
        clearTimeout(late)
        setPdf(read)
        setState('ready')
      } catch {
        if (gone) return
        clearTimeout(late)
        setState('failed')
        setFailures((f) => f + 1)
      }
    })()
    return () => {
      gone = true
      clearTimeout(late)
      destroy(task)
    }
  }, [src, attempt])
  const retry = useCallback(() => setAttempt((a) => a + 1), [])
  // A page that fails fails the document once, however many pages fail with it.
  const now = useRef(state)
  now.current = state
  const fail = useCallback(() => {
    if (now.current === 'failed') return
    now.current = 'failed'
    setFailures((f) => f + 1)
    setState('failed')
  }, [])
  const drawn = useCallback(
    (n: number) => setDrawn((had) => (had.has(n) ? had : new Set(had).add(n))),
    [],
  )
  // Shown whole, the document's failures are behind it: a later one is a first again.
  if (state === 'ready' && pdf && drawnPages.size >= pdf.numPages && failures > 0) setFailures(0)
  return {
    pdf,
    state: src ? state : 'loading',
    retry,
    fail,
    drawn,
    due: (n: number) => n === 1 || drawnPages.has(n - 1),
    viewer: {
      failures,
      progress,
      busy: !pdf || drawnPages.size < pdf.numPages,
      drawn: drawnPages.size > 0,
      onRetry: retry,
    },
  }
}

/** A page count as the portals write it last in a document's line (« 48 pages », « 1 page »). */
const PAGE_COUNT = /^\d[\d\u00a0\u202f ]*\s?pages?$/i

/**
 * The line under a document's title while nothing is drawn (D0 v115, D1 v266): the file's size
 * in place of its page count (« PDF · 1,8 Mo »), once pdf.js knows it; else the line as it is.
 */
export function sizedMeta(meta: string, bytes: number | null | undefined, locale: Locale): string {
  if (!bytes) return meta
  const size = fill(t('ui.viewer.megabytes', locale), {
    n: formatNumber(Math.round(bytes / 100_000) / 10, locale, 1),
  })
  const parts = meta.split(' · ')
  if (PAGE_COUNT.test(parts.at(-1) ?? '')) parts.pop()
  return [...parts.filter(Boolean), size].join(' · ')
}

/** The text of a page as pdf.js gives it: its runs in order, a line's end kept as one. */
export function textOf(content: { items: readonly object[] }): string {
  return content.items
    .map((item) =>
      'str' in item ? `${String(item.str)}${'hasEOL' in item && item.hasEOL ? '\n' : ''}` : '',
    )
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * One page of the document, drawn by pdf.js once it nears the view of the viewer's scrolling
 * stage, as an image filling the kit's sheet; the sheet is white until then. A page that cannot
 * be drawn calls `onFail`.
 */
export function PdfPage({
  pdf,
  n,
  locale,
  onFail,
  onDrawn,
  pending = false,
  due = false,
}: {
  pdf: PDFDocumentProxy | null
  n: number
  locale: Locale
  onFail: () => void
  /** Told once the page is drawn. */
  onDrawn?: (n: number) => void
  /** DocumentViewer's page still to draw (D0 v115): its spinner and « Page 3 sur 12 ». */
  pending?: boolean
  /** Drawn even out of view: the page before it is drawn (`Pdf.due`). */
  due?: boolean
}) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  const [image, setImage] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)

  useEffect(() => {
    const sheet = box.current?.parentElement
    if (!sheet || near) return
    if (due) {
      setNear(true)
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    // The stage scrolls the pages: the margin widens it, not the window, which clips it.
    const root = sheet.closest('.iv-docviewer__stage')
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { root, rootMargin: '800px 0px' },
    )
    seen.observe(sheet)
    return () => seen.disconnect()
  }, [near, due])

  useEffect(() => {
    if (!pdf || !near) return
    if (n > pdf.numPages) {
      onFail()
      return
    }
    let gone = false
    let url: string | null = null
    let cancel: (() => void) | null = null
    let release: (() => void) | null = null
    ;(async () => {
      const done = await turn()
      release = done
      let page: Awaited<ReturnType<PDFDocumentProxy['getPage']>> | null = null
      const canvas = document.createElement('canvas')
      try {
        if (gone) return
        page = await pdf.getPage(n)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: DRAWN_WIDTH / base.width })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const task = page.render({ canvas, viewport })
        cancel = () => task.cancel()
        await task.promise
        const blob = await new Promise<Blob | null>((made) =>
          canvas.toBlob(made, 'image/jpeg', 0.88),
        )
        if (gone) return
        if (!blob) throw new Error('page not drawn')
        url = URL.createObjectURL(blob)
        setImage(url)
        onDrawn?.(n)
        // The page's text, read in place of its picture (RGAA 1.1); a page without any is a picture.
        try {
          setText(textOf(await page.getTextContent()))
        } catch {
          // A text layer that cannot be read leaves the page named « Page n », as before.
        }
      } catch {
        if (!gone) onFail()
      } finally {
        // The canvas's memory is given back at once, not when collected.
        canvas.width = 0
        canvas.height = 0
        page?.cleanup()
        done()
      }
    })()
    return () => {
      gone = true
      cancel?.()
      release?.()
      if (url) URL.revokeObjectURL(url)
    }
  }, [pdf, near, n, onFail, onDrawn])

  return (
    <ViewerPage
      n={n}
      text={text}
      pending={image || !pending ? undefined : pdf?.numPages}
      locale={locale}
    >
      {image ? (
        // biome-ignore lint/performance/noImgElement: a page drawn in the browser, a blob address
        <img className="iv-pdfpage" src={image} alt="" />
      ) : (
        <span ref={box} className="iv-pdfpage-wait" aria-hidden="true" />
      )}
    </ViewerPage>
  )
}

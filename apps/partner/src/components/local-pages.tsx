'use client'

import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { useEffect, useState } from 'react'

/**
 * The document dropped in PAR-22, shown in PAR-23 from the adviser's own file, in the browser:
 * `core` removes its copy once read and never sends it back (`docs/adr/2026-12-06-prefill-from-a-
 * document.md`). A PDF is drawn by pdf.js, page by page; an image is shown as it is.
 */

/** The width a page is drawn at, in pixels: sharp to about 200 % in the review's column. */
const DRAWN_WIDTH = 1400

/** The legacy build: the modern one needs APIs an older iOS WebView lacks (investor, #692). */
const loadPdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs')

/** A document not opened by then is said failed, not left loading (investor's `PDF_TIMEOUT_MS`). */
export const LOCAL_PDF_TIMEOUT_MS = 45_000

/**
 * pdf.js shares one worker: a document still being destroyed makes the next `getDocument` throw
 * (« the worker is being destroyed »), so a new file waits for the destroys under way. A worker
 * that never answers is ended past the time limit, and the next file starts a new one. As
 * investor's `pdf-pages.tsx`, which reads a stored document by its address.
 */
let destroying: Promise<unknown> = Promise.resolve()
let library: Awaited<ReturnType<typeof loadPdfjs>> | null = null
function dropWorker() {
  const port = library?.GlobalWorkerOptions.workerPort as Worker | null | undefined
  if (!library || !port) return
  port.terminate?.()
  library.GlobalWorkerOptions.workerPort = null
  destroying = Promise.resolve()
}

export type LocalDocument =
  | { kind: 'pdf'; pdf: PDFDocumentProxy; pages: number }
  | { kind: 'image'; url: string; pages: 1 }
  | { kind: 'failed' }
  | { kind: 'loading' }

/** The file read in the browser: its pages, or failed when pdf.js cannot open it. */
export function useLocalDocument(file: File | null): LocalDocument {
  const [doc, setDoc] = useState<LocalDocument>({ kind: 'loading' })
  useEffect(() => {
    if (!file) {
      setDoc({ kind: 'loading' })
      return
    }
    let gone = false
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file)
      setDoc({ kind: 'image', url, pages: 1 })
      return () => URL.revokeObjectURL(url)
    }
    let task: { destroy: () => Promise<void> } | null = null
    const late = setTimeout(() => {
      if (gone) return
      gone = true
      dropWorker()
      setDoc({ kind: 'failed' })
    }, LOCAL_PDF_TIMEOUT_MS)
    ;(async () => {
      try {
        const pdfjs = await loadPdfjs()
        library = pdfjs
        const data = new Uint8Array(await file.arrayBuffer())
        await destroying
        if (gone) return
        if (!pdfjs.GlobalWorkerOptions.workerPort)
          pdfjs.GlobalWorkerOptions.workerPort = new Worker(
            new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url),
            { type: 'module' },
          )
        const loading = pdfjs.getDocument({ data })
        task = loading
        const pdf = await loading.promise
        if (gone) return
        clearTimeout(late)
        setDoc({ kind: 'pdf', pdf, pages: pdf.numPages })
      } catch {
        if (gone) return
        clearTimeout(late)
        setDoc({ kind: 'failed' })
      }
    })()
    return () => {
      gone = true
      clearTimeout(late)
      if (task) {
        const ending = task.destroy().catch(() => undefined)
        destroying = Promise.all([destroying, ending])
      }
    }
  }, [file])
  return doc
}

/** One page of the document as an image URL, drawn once asked; null while it is drawn. */
export function usePageImage(doc: LocalDocument, n: number): string | null | 'failed' {
  const [image, setImage] = useState<string | null | 'failed'>(null)
  useEffect(() => {
    if (doc.kind === 'image') {
      setImage(doc.url)
      return
    }
    if (doc.kind !== 'pdf') {
      setImage(doc.kind === 'failed' ? 'failed' : null)
      return
    }
    let gone = false
    let url: string | null = null
    let cancel: (() => void) | null = null
    setImage(null)
    ;(async () => {
      try {
        const page = await doc.pdf.getPage(Math.min(Math.max(1, n), doc.pages))
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: DRAWN_WIDTH / base.width })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const task = page.render({ canvas, viewport })
        cancel = () => task.cancel()
        await task.promise
        const blob = await new Promise<Blob | null>((made) =>
          canvas.toBlob(made, 'image/jpeg', 0.88),
        )
        page.cleanup()
        if (gone) return
        if (!blob) throw new Error('page not drawn')
        url = URL.createObjectURL(blob)
        setImage(url)
      } catch {
        if (!gone) setImage('failed')
      }
    })()
    return () => {
      gone = true
      cancel?.()
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc, n])
  return image
}

// @vitest-environment happy-dom
// PAR-23's document, read in the browser from the adviser's own file: failed past its time limit
// with the worker that did not answer ended, and a new file opened only once the previous one is
// destroyed (pdf.js shares one worker). pdf.js is replaced by a stub, as investor's viewers test.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_PDF_TIMEOUT_MS, type LocalDocument, useLocalDocument } from './local-pages'

type Loading = { promise: Promise<unknown>; destroy: () => Promise<void> }
const getDocument = vi.fn<(args: { data: Uint8Array }) => Loading>()
const options = vi.hoisted(() => ({ workerPort: null as unknown }))
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: options,
  getDocument: (args: { data: Uint8Array }) => getDocument(args),
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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

let root: Root | undefined
let seen: LocalDocument = { kind: 'loading' }
function Probe({ file }: { file: File | null }) {
  seen = useLocalDocument(file)
  return null
}
const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' })
const show = (file: File | null) => act(() => root?.render(<Probe file={file} />))
async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

beforeEach(() => {
  worker.destroying = false
  options.workerPort = { terminate: vi.fn() }
  seen = { kind: 'loading' }
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  getDocument.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('PAR-23, the document read from the adviser’s file', () => {
  it('opens another file once the previous one is destroyed, never failing it', async () => {
    getDocument.mockImplementation(() => opens(Promise.resolve({ numPages: 2 })))
    show(pdf('a.pdf'))
    await settle()
    expect(seen).toMatchObject({ kind: 'pdf', pages: 2 })
    getDocument.mockImplementation(() => opens(Promise.resolve({ numPages: 4 })))
    show(pdf('b.pdf'))
    await settle()
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    await settle()
    expect(seen).toMatchObject({ kind: 'pdf', pages: 4 })
  })

  // Last: its fake clock holds the destroy of the file it leaves open.
  it('says failed after its time limit, and ends the worker that does not answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const port = options.workerPort as { terminate: ReturnType<typeof vi.fn> }
    getDocument.mockImplementation(() => opens(new Promise(() => undefined)))
    show(pdf('a.pdf'))
    await act(async () => vi.advanceTimersByTimeAsync(LOCAL_PDF_TIMEOUT_MS - 1))
    expect(seen.kind).toBe('loading')
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect([seen.kind, port.terminate.mock.calls.length]).toEqual(['failed', 1])
  })
})

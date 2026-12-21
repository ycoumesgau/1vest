// The piece's « Prendre une photo » inside the mobile app (MOB-03, happy-dom): the phone's scanner
// through the bridge, the journey step's name with it, and the scanned page sent like a dropped file.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PieceDrop, type PieceSend, type PieceTexts } from './piece'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const TEXTS: PieceTexts = {
  drop: 'Glissez ici votre pièce',
  over: 'Déposez-la',
  hint: 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
  phone: 'Photo avec mon téléphone',
  camera: 'Prendre une photo',
  received: 'Bien reçu',
  kept: 'Ce document est conservé dans votre dossier.',
  failed: 'L’envoi a échoué.',
  type: 'Ce format n’est pas accepté.',
  size: 'Ce fichier dépasse 20 Mo.',
}

class FakeXhr {
  status = 200
  upload = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
const posted: string[] = []
const realXhr = globalThis.XMLHttpRequest
const realUa = navigator.userAgent
const w = window as unknown as { ReactNativeWebView?: { postMessage: (d: string) => void } }

function asApp(on: boolean) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: on ? `${realUa} OnevestDemoApp/0.1.0` : realUa,
  })
  if (on) w.ReactNativeWebView = { postMessage: (d) => posted.push(d) }
  else delete w.ReactNativeWebView
}

beforeEach(() => {
  posted.length = 0
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  globalThis.XMLHttpRequest = realXhr
  asApp(false)
})

function render(send: PieceSend, onFiled = vi.fn()) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <>
        <ol className="iv-journey__rail">
          <li>
            <span aria-current="step">
              <span>2</span>
              <span>
                Identité<span className="iv-sr">en cours</span>
              </span>
            </span>
          </li>
        </ol>
        <PieceDrop
          piece={null}
          send={send}
          onFiled={onFiled}
          onRemove={() => {}}
          texts={TEXTS}
          locale="fr"
        />
      </>,
    ),
  )
  return onFiled
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))

describe('« Prendre une photo » in the app', () => {
  it('asks the phone’s scanner with the step’s name, then sends the page as a JPEG', async () => {
    asApp(true)
    const prepare = vi.fn(async () => ({ ok: true, key: 'k', url: 'https://bucket.example/k' }))
    const file = vi.fn(async () => ({ ok: true, id: 'p1', title: 'Pièce' }))
    const onFiled = render({ prepare, file })
    const camera = document.querySelector('input[capture]') as HTMLInputElement
    const clicked = vi.spyOn(camera, 'click')

    await act(async () => button('Prendre une photo')?.click())
    expect(clicked).not.toHaveBeenCalled()
    const asked = JSON.parse(posted[0] ?? '{}')
    expect(asked).toMatchObject({ type: 'scan.request', pages: 1, step: 'Identité' })

    const detail = JSON.stringify({
      tag: 'iv-bridge-1',
      type: 'scan.result',
      id: asked.id,
      pages: [{ mimeType: 'image/jpeg', base64: btoa('\xff\xd8\xff') }],
    })
    await act(async () => {
      window.dispatchEvent(new CustomEvent('iv-shell', { detail }))
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(prepare).toHaveBeenCalledWith({ mimeType: 'image/jpeg', sizeBytes: 3 })
    expect(file).toHaveBeenCalledWith({
      key: 'k',
      mimeType: 'image/jpeg',
      name: 'Identité.jpg',
    })
    // Said scanned: one scan showing both faces reads « Recto et verso, scanné » (D1 (suite) v56).
    expect(onFiled).toHaveBeenCalledWith({ id: 'p1', name: 'Pièce', scanned: true })
  })

  it('sends nothing when the scan is cancelled', async () => {
    asApp(true)
    const prepare = vi.fn()
    render({ prepare, file: vi.fn() })
    await act(async () => button('Prendre une photo')?.click())
    const asked = JSON.parse(posted[0] ?? '{}')
    expect(asked.type).toBe('scan.request')
    const detail = JSON.stringify({ tag: 'iv-bridge-1', type: 'scan.cancelled', id: asked.id })
    await act(async () => {
      window.dispatchEvent(new CustomEvent('iv-shell', { detail }))
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(prepare).not.toHaveBeenCalled()
    expect(document.body.textContent?.includes(TEXTS.drop)).toBe(true)
  })

  it('keeps the phone’s camera in a browser', async () => {
    render({ prepare: vi.fn(), file: vi.fn() })
    const camera = document.querySelector('input[capture]') as HTMLInputElement
    const clicked = vi.spyOn(camera, 'click').mockImplementation(() => {})
    await act(async () => button('Prendre une photo')?.click())
    expect(clicked).toHaveBeenCalledTimes(1)
    expect(posted).toEqual([])
  })
})

describe('the day’s cap of uploads (#227)', () => {
  /** A file chosen in the drop zone's input, as a person picks it. */
  async function choose() {
    const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement
    const picked = new File(['%PDF-1.7'], 'rib.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { configurable: true, value: [picked] })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((r) => setTimeout(r, 0))
    })
  }

  it('says the day’s limit over the zone, not a failed send, and sends nothing', async () => {
    const file = vi.fn()
    render({ prepare: vi.fn(async () => ({ ok: false, error: 'daily_cap' })), file })
    await choose()
    expect(document.body.textContent?.includes('Limite du jour atteinte.')).toBe(true)
    expect(document.body.textContent?.includes(TEXTS.failed)).toBe(false)
    expect(file).not.toHaveBeenCalled()
    // Closed, it goes; the zone stays.
    await act(async () => (document.querySelector('.iv-demolimit button') as HTMLElement)?.click())
    expect(document.body.textContent?.includes('Limite du jour atteinte.')).toBe(false)
    expect(document.body.textContent?.includes(TEXTS.drop)).toBe(true)
  })

  it('says a failed send for any other refusal', async () => {
    render({ prepare: vi.fn(async () => ({ ok: false })), file: vi.fn() })
    await choose()
    expect(document.body.textContent?.includes(TEXTS.failed)).toBe(true)
    expect(document.body.textContent?.includes('Limite du jour atteinte.')).toBe(false)
  })
})

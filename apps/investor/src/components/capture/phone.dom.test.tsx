// MOB-06's phone page (D1 `MPhoto`, happy-dom): the arrival, a photo sent as « Page 1 », taken
// again in its place, the other side, a refusal, six at most, « Terminer », and a link gone.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturePhone, type CaptureSend, type CaptureTexts, MAX_PHOTOS } from './phone'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const TEXTS: CaptureTexts & { another: string } = {
  title: 'Photographiez votre pièce d’identité',
  shown: 'Votre pièce d’identité s’affiche sur votre ordinateur.',
  lead: 'La photo part vers votre ordinateur.',
  connected: 'Téléphone connecté à votre ordinateur',
  note: 'Cette page n’ouvre pas votre espace.',
  take: 'Prendre une photo',
  tip: 'Posez la pièce à plat.',
  sent: 'Photo envoyée',
  page: 'Page {{n}}',
  pageSent: 'Envoyée',
  retake: 'Reprendre',
  another: 'Photographier l’autre face',
  finish: 'Terminer',
  finishNote: 'Après « Terminer », vous pouvez fermer cette page.',
  finishFailed: 'La fin de l’envoi n’a pas été prise en compte. Réessayez.',
  done: 'Vous pouvez fermer cette page.',
  refused: 'Cette photo n’a pas pu être envoyée. Reprenez-la.',
  expiredTitle: 'Ce lien n’est plus valable',
  expiredText: 'Affichez un nouveau code.',
}

class FakeXhr {
  status = 200
  upload = { onprogress: null }
  onload: (() => void) | null = null
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.())
  }
}

let root: Root | undefined
let host: HTMLDivElement
const realXhr = globalThis.XMLHttpRequest

beforeEach(() => {
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  globalThis.XMLHttpRequest = realXhr
})

let filed = 0
function sender(over: Partial<CaptureSend> = {}): CaptureSend {
  filed = 0
  return {
    prepare: vi.fn(async () => ({ ok: true as const, url: 'https://bucket.example/k' })),
    send: vi.fn(async () => {
      filed += 1
      return {
        ok: true as const,
        documentId: `0000000${filed}-0000-4000-8000-000000000000`,
        photos: filed,
      }
    }),
    finish: vi.fn(async () => ({ ok: true as const })),
    ...over,
  }
}

function render(
  send: CaptureSend,
  props: { photos?: number; gone?: boolean; texts?: CaptureTexts } = {},
) {
  root = createRoot(host)
  act(() =>
    root?.render(
      <CapturePhone
        photos={props.photos ?? 0}
        gone={props.gone}
        send={send}
        texts={props.texts ?? TEXTS}
        locale="fr"
      />,
    ),
  )
}

const text = () => host.textContent ?? ''
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)
async function pick(name = 'p.jpg', type = 'image/jpeg') {
  const input = host.querySelector('input[capture]') as HTMLInputElement
  const file = new File(['x'], name, { type })
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

describe('the phone page of a capture link (MOB-06)', () => {
  it('arrives with the document asked, the phone connected, the note, and « Prendre une photo »', () => {
    render(sender())
    expect(host.querySelector('h1')?.textContent).toBe(TEXTS.title)
    expect(text().includes(TEXTS.connected)).toBe(true)
    expect(text().includes(TEXTS.note)).toBe(true)
    expect(button(TEXTS.take) === undefined).toBe(false)
    expect(button(TEXTS.finish)).toBeUndefined()
  })

  it('sends a photo as « Page 1 · Envoyée », then the other side, and « Reprendre » replaces it', async () => {
    const send = sender()
    render(send)
    await act(async () => button(TEXTS.take)?.click())
    await pick()
    expect(host.querySelector('h1')?.textContent).toBe(TEXTS.sent)
    expect(text().includes('Page 1Envoyée')).toBe(true)
    expect(send.prepare).toHaveBeenCalledWith({ mimeType: 'image/jpeg', sizeBytes: 1 })
    await act(async () => button(TEXTS.another)?.click())
    await pick()
    expect(text().includes('Page 2Envoyée')).toBe(true)
    const retakes = [...host.querySelectorAll('button')].filter(
      (b) => b.textContent === TEXTS.retake,
    )
    expect(retakes.length).toBe(2)
    await act(async () => retakes[0]?.click())
    await pick()
    const first = '00000001-0000-4000-8000-000000000000'
    expect(send.prepare).toHaveBeenLastCalledWith({
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      replaces: first,
    })
    expect(send.send).toHaveBeenLastCalledWith(first)
    expect(host.querySelectorAll('.iv-file').length).toBe(2)
  })

  it('offers no other photo for a piece that is not a card, only « Reprendre » and « Terminer »', async () => {
    const { another: _, ...page } = TEXTS
    render(sender(), { texts: page })
    await act(async () => button(TEXTS.take)?.click())
    await pick()
    expect(text().includes('Page 1Envoyée')).toBe(true)
    expect(button(TEXTS.take)).toBeUndefined()
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      TEXTS.retake,
      TEXTS.finish,
    ])
    expect(button(TEXTS.finish) === undefined).toBe(false)
  })

  it('says a refused photo on its row, and takes it again in that row', async () => {
    const send = sender()
    render(send)
    await act(async () => button(TEXTS.take)?.click())
    await pick('p.gif', 'image/gif')
    expect(send.prepare).not.toHaveBeenCalled()
    // No photo is sent yet: the arrival's title stays.
    expect(host.querySelector('h1')?.textContent).toBe(TEXTS.title)
    expect(host.querySelector('[role="alert"]')?.textContent?.includes(TEXTS.refused)).toBe(true)
    await act(async () => button(TEXTS.take)?.click())
    await pick()
    expect(host.querySelectorAll('.iv-file').length).toBe(1)
    expect(text().includes('Page 1Envoyée')).toBe(true)
  })

  it(`offers no other photo past ${MAX_PHOTOS}, and « Terminer » leaves only the closing words`, async () => {
    const send = sender()
    render(send, { photos: MAX_PHOTOS })
    expect(button(TEXTS.another)).toBeUndefined()
    await act(async () => button(TEXTS.finish)?.click())
    expect(send.finish).toHaveBeenCalledTimes(1)
    expect(text().includes(TEXTS.done)).toBe(true)
    expect(host.querySelectorAll('button').length).toBe(0)
  })

  it('says « Terminer » was not heard, and keeps the page to try again', async () => {
    const send = sender({ finish: vi.fn(async () => ({ ok: false as const, gone: false })) })
    render(send, { photos: 1 })
    await act(async () => button(TEXTS.finish)?.click())
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(TEXTS.finishFailed)
    expect(text().includes(TEXTS.done)).toBe(false)
    expect(button(TEXTS.finish) === undefined).toBe(false)
  })

  it('shows « Ce lien n’est plus valable » for a link gone, at arrival or when a photo is sent', async () => {
    render(sender(), { gone: true })
    expect(host.querySelector('h1')?.textContent).toBe(TEXTS.expiredTitle)
    act(() => root?.unmount())
    render(sender({ prepare: vi.fn(async () => ({ ok: false as const, gone: true })) }))
    await act(async () => button(TEXTS.take)?.click())
    await pick()
    expect(host.querySelector('h1')?.textContent).toBe(TEXTS.expiredTitle)
    expect(host.querySelectorAll('button').length).toBe(0)
  })
})

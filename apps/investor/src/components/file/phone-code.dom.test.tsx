// MOB-06 at the desk (D0 `FileDrop`, « Passage au téléphone », happy-dom): « Photo avec mon
// téléphone » shows a capture link's QR code, follows the phone, files each photo it sends, and
// offers a new code once the link expired.

import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import type { CaptureLinkState } from './capture-actions'
import type { PieceCapture } from './phone-code'
import { LOST_AFTER, POLL_MS } from './phone-code'
import { type Piece, PieceDrop, type PieceTexts } from './piece'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const TEXTS: PieceTexts = {
  drop: 'Glissez ici votre pièce',
  over: 'Déposez-la',
  hint: 'PDF, JPEG, PNG ou HEIC',
  phone: 'Photo avec mon téléphone',
  camera: 'Prendre une photo',
  received: 'Bien reçu',
  kept: 'Conservé.',
  failed: 'Échec.',
  type: 'Format refusé.',
  size: 'Trop lourd.',
}
const CODE = {
  title: 'Prendre la photo avec mon téléphone',
  text: 'Scannez ce code.',
  qr: 'Code QR à scanner avec votre téléphone',
  waiting: 'En attente de votre téléphone…',
  connected: 'Téléphone connecté. En attente de la photo…',
  expired: 'Ce code n’est plus valable.',
  failed: 'Le code n’a pas pu s’afficher.',
  again: 'Afficher un nouveau code',
  photo: 'Photo prise avec le téléphone',
}
const ID = '6f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const PATH = `/capture/${'a'.repeat(43)}`
const PHOTO = (n: number) => `0000000${n}-0000-4000-8000-000000000000`

let root: Root | undefined
let host: HTMLDivElement
let answers: (CaptureLinkState | null)[]

beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  vi.useRealTimers()
})

function capture(over: Partial<PieceCapture> = {}): PieceCapture {
  return {
    open: vi.fn(async () => ({ ok: true as const, id: ID, path: PATH })),
    state: vi.fn(async () =>
      answers.length > 0
        ? (answers.shift() ?? null)
        : ({ state: 'waiting', documentId: null, documentIds: [] } as CaptureLinkState),
    ),
    texts: CODE,
    ...over,
  }
}

const at = (state: CaptureLinkState['state'], ...ids: number[]): CaptureLinkState => ({
  state,
  documentId: ids.length > 0 ? PHOTO(ids[ids.length - 1] as number) : null,
  documentIds: ids.map(PHOTO),
})

/** The zone as a step holds it: the piece filed shows, « Retirer le document » clears it. */
function Held({
  c,
  onFiled,
  onMore,
  drops = false,
}: {
  c: PieceCapture
  onFiled: Mock
  onMore?: Mock
  drops?: boolean
}) {
  const [piece, setPiece] = useState<Piece | null>(null)
  return (
    <PieceDrop
      piece={piece}
      send={{
        prepare: async () =>
          drops ? { ok: true, key: 'k', url: 'https://bucket.example/k' } : { ok: false },
        file: async () => (drops ? { ok: true, id: PHOTO(9), title: 'scan.jpg' } : { ok: false }),
        capture: c,
      }}
      onFiled={(p) => {
        onFiled(p)
        setPiece(p)
      }}
      {...(onMore ? { onMore } : {})}
      onRemove={() => setPiece(null)}
      texts={TEXTS}
      handover={false}
      locale="fr"
    />
  )
}

function renderHeld(c: PieceCapture, onMore?: Mock, drops = false) {
  const onFiled = vi.fn()
  root = createRoot(host)
  act(() => root?.render(<Held c={c} onFiled={onFiled} onMore={onMore} drops={drops} />))
  return onFiled
}

function render(c: PieceCapture | undefined, onFiled = vi.fn()) {
  root = createRoot(host)
  act(() =>
    root?.render(
      <PieceDrop
        piece={null}
        send={{
          prepare: async () => ({ ok: false }),
          file: async () => ({ ok: false }),
          ...(c ? { capture: c } : {}),
        }}
        onFiled={onFiled}
        onRemove={() => {}}
        texts={TEXTS}
        handover={false}
        locale="fr"
      />,
    ),
  )
  return onFiled
}

const text = () => host.textContent ?? ''
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)
const poll = () => act(async () => vi.advanceTimersByTimeAsync(POLL_MS))

describe('« Photo avec mon téléphone » at the desk (MOB-06)', () => {
  it('shows the link’s QR code, waiting, then the phone connected', async () => {
    answers = [at('opened')]
    const c = capture()
    render(c)
    await act(async () => button(TEXTS.phone)?.click())
    expect(c.open).toHaveBeenCalledTimes(1)
    const qr = host.querySelector('.iv-qr[role="img"]')
    expect(qr?.getAttribute('aria-label')).toBe(CODE.qr)
    expect((qr?.querySelector('path')?.getAttribute('d') ?? '').length > 100).toBe(true)
    expect(text().includes(CODE.waiting)).toBe(true)
    // The desk's button goes while its code shows.
    expect(button(TEXTS.phone)).toBeUndefined()
    await poll()
    expect(c.state).toHaveBeenCalledWith(ID)
    expect(text().includes(CODE.connected)).toBe(true)
  })

  it('files each photo the phone sends, the latest last, and stops at « Terminer »', async () => {
    answers = [at('received', 1), at('received', 1), at('received', 1, 2), at('finished', 1, 2)]
    const c = capture()
    const onFiled = render(c)
    await act(async () => button(TEXTS.phone)?.click())
    await poll()
    expect(onFiled).toHaveBeenLastCalledWith({ id: PHOTO(1), name: CODE.photo })
    expect(host.querySelector('.iv-qr')).toBe(null)
    await poll()
    await poll()
    await poll()
    expect(onFiled.mock.calls.map(([p]) => p.id)).toEqual([PHOTO(1), PHOTO(2)])
    const asked = (c.state as ReturnType<typeof vi.fn>).mock.calls.length
    await poll()
    expect((c.state as ReturnType<typeof vi.fn>).mock.calls.length).toBe(asked)
  })

  it('offers a new code once the link expired, and when no code could be made', async () => {
    answers = [at('expired')]
    const c = capture()
    render(c)
    await act(async () => button(TEXTS.phone)?.click())
    await poll()
    expect(text().includes(CODE.expired)).toBe(true)
    expect(host.querySelector('.iv-qr')).toBe(null)
    await act(async () => button(CODE.again)?.click())
    expect(c.open).toHaveBeenCalledTimes(2)
    expect(host.querySelector('.iv-qr') === null).toBe(false)
    act(() => root?.unmount())
    render(capture({ open: vi.fn(async () => ({ ok: false as const })) }))
    await act(async () => button(TEXTS.phone)?.click())
    expect(text().includes(CODE.failed)).toBe(true)
  })

  it('files the second photo of a sitting as the other face, and a retaken one again', async () => {
    answers = [at('received', 1), at('received', 1, 2), at('received', 3, 2)]
    const onMore = vi.fn()
    const onFiled = renderHeld(capture(), onMore)
    await act(async () => button(TEXTS.phone)?.click())
    await poll()
    await poll()
    expect(onFiled.mock.calls.map(([p]) => p.id)).toEqual([PHOTO(1)])
    expect(onMore.mock.calls.map(([p]) => p.id)).toEqual([PHOTO(2)])
    await poll()
    expect(onFiled.mock.calls.map(([p]) => p.id)).toEqual([PHOTO(1), PHOTO(3)])
    expect(onMore).toHaveBeenCalledTimes(1)
  })

  it('stops filing once « Retirer le document » cleared the phone’s photo', async () => {
    answers = [at('received', 1)]
    const c = capture()
    const onFiled = renderHeld(c)
    await act(async () => button(TEXTS.phone)?.click())
    await poll()
    expect(onFiled).toHaveBeenCalledTimes(1)
    const remove = host.querySelector<HTMLButtonElement>('button[aria-label="Retirer le document"]')
    await act(async () => remove?.click())
    answers = [at('received', 1, 2)]
    const asked = (c.state as Mock).mock.calls.length
    await poll()
    await poll()
    expect((c.state as Mock).mock.calls.length).toBe(asked)
    expect(onFiled).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.iv-qr')).toBe(null)
  })

  it('ends the code when a piece is dropped from the computer meanwhile', async () => {
    const realXhr = globalThis.XMLHttpRequest
    globalThis.XMLHttpRequest = class {
      status = 200
      upload = { onprogress: null }
      onload: (() => void) | null = null
      open() {}
      setRequestHeader() {}
      send() {
        queueMicrotask(() => this.onload?.())
      }
    } as unknown as typeof XMLHttpRequest
    try {
      const c = capture()
      const onFiled = renderHeld(c, undefined, true)
      await act(async () => button(TEXTS.phone)?.click())
      expect(host.querySelector('.iv-qr') === null).toBe(false)
      const input = host.querySelector('input[capture]') as HTMLInputElement
      const file = new File(['x'], 'scan.jpg', { type: 'image/jpeg' })
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      for (let i = 0; i < 5; i++) await act(async () => vi.advanceTimersByTimeAsync(0))
      expect(onFiled).toHaveBeenLastCalledWith({ id: PHOTO(9), name: 'scan.jpg' })
      expect(host.querySelector('.iv-qr')).toBe(null)
      const asked = (c.state as Mock).mock.calls.length
      await poll()
      expect((c.state as Mock).mock.calls.length).toBe(asked)
    } finally {
      globalThis.XMLHttpRequest = realXhr
    }
  })

  it(`gives up the code after ${LOST_AFTER} refused answers, and offers a new one`, async () => {
    answers = Array.from({ length: LOST_AFTER }, () => null)
    const c = capture()
    render(c)
    await act(async () => button(TEXTS.phone)?.click())
    for (let i = 0; i < LOST_AFTER; i++) await poll()
    expect(text().includes(CODE.failed)).toBe(true)
    expect(host.querySelector('.iv-qr')).toBe(null)
    const asked = (c.state as Mock).mock.calls.length
    await poll()
    expect((c.state as Mock).mock.calls.length).toBe(asked)
    expect(button(CODE.again) === undefined).toBe(false)
  })

  it('keeps the code through refused answers that are not in a row', async () => {
    const ok = at('opened')
    answers = [null, null, ok, null, null, ok, null, null, ok]
    render(capture())
    await act(async () => button(TEXTS.phone)?.click())
    for (let i = 0; i < 9; i++) await poll()
    expect(host.querySelector('.iv-qr') === null).toBe(false)
    expect(text().includes(CODE.failed)).toBe(false)
  })

  it('drops an answer that comes back after « Retirer le document », and asks no more', async () => {
    answers = [at('received', 1)]
    let late: ((s: CaptureLinkState) => void) | undefined
    const c = capture()
    const first = c.state
    let calls = 0
    c.state = vi.fn(async (id: string) => {
      calls += 1
      if (calls === 2) return new Promise<CaptureLinkState>((resolve) => (late = resolve))
      return first(id)
    })
    const onFiled = renderHeld(c)
    await act(async () => button(TEXTS.phone)?.click())
    await poll()
    expect(onFiled).toHaveBeenCalledTimes(1)
    await poll()
    expect(typeof late).toBe('function')
    const remove = host.querySelector<HTMLButtonElement>('button[aria-label="Retirer le document"]')
    await act(async () => remove?.click())
    await act(async () => late?.(at('received', 1, 2)))
    await poll()
    await poll()
    expect(onFiled).toHaveBeenCalledTimes(1)
    expect(calls).toBe(2)
  })

  it('keeps no phone button without a capture link where the page has no handover', () => {
    render(undefined)
    expect(button(TEXTS.phone)).toBeUndefined()
  })
})

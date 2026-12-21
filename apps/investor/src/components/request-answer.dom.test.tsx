// INV-56 with MOB-06 (D1 `Demande` draws the phone in its drop, happy-dom): the request's piece
// can come from the phone; `core` files each photo on the requirement, the page says it is sent.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaptureLinkState } from './file/capture-actions'
import { type PieceCapture, POLL_MS } from './file/phone-code'
import { RequestAnswer } from './request-answer'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))

const PHOTO = '00000001-0000-4000-8000-000000000000'
const TEXTS = {
  doc: 'Document',
  drop: 'Glissez ici le justificatif',
  over: 'Déposez-le',
  hint: 'PDF, JPEG, PNG ou HEIC',
  kept: 'Conservé.',
  address: 'Corriger mon adresse',
  sent: 'Envoyé',
  failed: 'Échec.',
  type: 'Format refusé.',
  size: 'Trop lourd.',
  thread: 'Échanges',
  threadMeta: 'Demande du 1er décembre',
  reply: 'Répondre',
  replyFailed: 'Non envoyé.',
  you: 'Vous',
  phone: 'Photo avec mon téléphone',
}

let root: Root | undefined
let host: HTMLDivElement
beforeEach(() => {
  vi.useFakeTimers()
  refresh.mockClear()
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  vi.useRealTimers()
})

function render(capture?: PieceCapture, props: { upload?: boolean; drops?: boolean } = {}) {
  root ??= createRoot(host)
  act(() =>
    root?.render(
      <RequestAnswer
        current={null}
        upload={props.upload ?? true}
        prepare={async () =>
          props.drops
            ? { ok: true, status: 200, key: 'k', url: 'https://bucket.example/k' }
            : { ok: false, status: 500 }
        }
        register={async () =>
          props.drops ? { ok: true, status: 201 } : { ok: false, status: 500 }
        }
        reply={null}
        messages={[]}
        status={{ tone: 'warning', label: 'À traiter' }}
        {...(capture ? { capture } : {})}
        texts={TEXTS}
        locale="fr"
      />,
    ),
  )
}

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)

function capture(got: CaptureLinkState): PieceCapture {
  return {
    open: vi.fn(async () => ({ ok: true as const, id: PHOTO, path: `/capture/${'e'.repeat(43)}` })),
    state: vi.fn(async () => got),
    texts: {
      title: 'Prendre la photo avec mon téléphone',
      text: 'Scannez ce code.',
      qr: 'Code QR',
      waiting: 'En attente de votre téléphone…',
      connected: 'Téléphone connecté.',
      expired: 'Expiré.',
      failed: 'Échec.',
      again: 'Afficher un nouveau code',
      photo: 'Photo prise avec le téléphone',
    },
  }
}

describe('INV-56, the piece from the phone (MOB-06)', () => {
  it('shows the code under the drop, and says the photo sent once core filed it', async () => {
    const c = capture({ state: 'received', documentId: PHOTO, documentIds: [PHOTO] })
    render(c)
    // At the desk only (hidden below 600 px), the button and its code.
    expect(button(TEXTS.phone)?.classList.contains('inv-piece-desk')).toBe(true)
    await act(async () => button(TEXTS.phone)?.click())
    expect(c.open).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.inv-piece-desk .iv-qr') === null).toBe(false)
    await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
    expect(host.textContent?.includes('Photo prise avec le téléphone')).toBe(true)
    expect(host.textContent?.includes(TEXTS.sent)).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('offers no phone without a capture link, nor once the piece can no longer be sent', () => {
    render()
    expect(button(TEXTS.phone)).toBeUndefined()
    act(() => root?.unmount())
    root = undefined
    render(capture({ state: 'waiting', documentId: null, documentIds: [] }), { upload: false })
    expect(button(TEXTS.phone)).toBeUndefined()
  })

  it('takes the code away once the piece can no longer be sent (the page refreshed)', async () => {
    const c = capture({ state: 'opened', documentId: null, documentIds: [] })
    render(c)
    await act(async () => button(TEXTS.phone)?.click())
    expect(host.querySelector('.iv-qr') === null).toBe(false)
    render(c, { upload: false })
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
      const c = capture({ state: 'waiting', documentId: null, documentIds: [] })
      render(c, { drops: true })
      await act(async () => button(TEXTS.phone)?.click())
      expect(host.querySelector('.iv-qr') === null).toBe(false)
      const input = host.querySelector('.iv-drop input[type=file]') as HTMLInputElement
      const file = new File(['x'], 'scan.pdf', { type: 'application/pdf' })
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      for (let i = 0; i < 5; i++) await act(async () => vi.advanceTimersByTimeAsync(0))
      expect(host.textContent?.includes('scan.pdf')).toBe(true)
      expect(host.querySelector('.iv-qr')).toBe(null)
      const asked = (c.state as ReturnType<typeof vi.fn>).mock.calls.length
      await act(async () => vi.advanceTimersByTimeAsync(POLL_MS))
      expect((c.state as ReturnType<typeof vi.fn>).mock.calls.length).toBe(asked)
    } finally {
      globalThis.XMLHttpRequest = realXhr
    }
  })
})

describe('#934 a question on her file: a document, a message, or both', () => {
  const realXhr = globalThis.XMLHttpRequest
  beforeEach(() => {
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
  })
  afterEach(() => {
    globalThis.XMLHttpRequest = realXhr
  })

  function answer(register: (key: string, mime: string, note?: string) => Promise<unknown>) {
    root ??= createRoot(host)
    act(() =>
      root?.render(
        <RequestAnswer
          current={null}
          upload
          prepare={async () => ({
            ok: true,
            status: 200,
            key: 'k',
            url: 'https://bucket.example/k',
          })}
          register={register as never}
          reply={async () => ({ ok: true, status: 200 })}
          messages={[]}
          status={{ tone: 'warning', label: 'À traiter' }}
          texts={TEXTS}
          locale="fr"
        />,
      ),
    )
  }
  async function type(text: string) {
    const area = host.querySelector('textarea') as HTMLTextAreaElement
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(area, text)
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  async function drop() {
    const input = host.querySelector('.iv-drop input[type=file]') as HTMLInputElement
    const file = new File(['x'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    for (let i = 0; i < 5; i++) await act(async () => vi.advanceTimersByTimeAsync(0))
  }

  it('the message typed goes with the document, in one answer', async () => {
    const register = vi.fn(async () => ({ ok: true, status: 201 }))
    answer(register)
    await type('Voici le relevé demandé.')
    await drop()
    expect(register).toHaveBeenCalledWith('k', 'application/pdf', 'Voici le relevé demandé.')
    expect((host.querySelector('textarea') as HTMLTextAreaElement | null)?.value ?? '').toBe('')
  })

  it('a document alone carries no message of hers', async () => {
    const register = vi.fn(async () => ({ ok: true, status: 201 }))
    answer(register)
    await drop()
    expect(register).toHaveBeenCalledWith('k', 'application/pdf', undefined)
  })

  it('refused (the request closed meanwhile): the page is read again', async () => {
    answer(async () => ({ ok: false, status: 409 }))
    await drop()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(
      host.textContent?.includes(TEXTS.failed) || host.querySelector('.iv-banner--error') !== null,
    ).toBe(true)
  })
})

describe('#985 « Je l’ai envoyé par e-mail » (D1 suite v18 `DossierEnvoyeEmail`)', () => {
  const EMAILED = { go: 'Je l’ai envoyé par e-mail', failed: 'Non enregistré.' }
  function mount(props: Partial<Parameters<typeof RequestAnswer>[0]>) {
    root ??= createRoot(host)
    act(() =>
      root?.render(
        <RequestAnswer
          current={null}
          upload
          prepare={async () => ({ ok: true, status: 200, key: 'k', url: 'https://b.example/k' })}
          register={async () => ({ ok: true, status: 201 })}
          reply={async () => ({ ok: true, status: 200 })}
          messages={[]}
          status={{ tone: 'warning', label: 'À traiter' }}
          texts={{ ...TEXTS, emailed: EMAILED }}
          locale="fr"
          {...props}
        />,
      ),
    )
  }

  it('one click, no confirmation: core is told, the page is read again', async () => {
    const sendByEmail = vi.fn(async () => ({ ok: true, status: 200 }))
    mount({ sendByEmail })
    await act(async () => button(EMAILED.go)?.click())
    for (let i = 0; i < 3; i++) await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(sendByEmail).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refused, says so, and reads the page again', async () => {
    mount({ sendByEmail: async () => ({ ok: false, status: 500 }) })
    await act(async () => button(EMAILED.go)?.click())
    for (let i = 0; i < 3; i++) await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(host.textContent).toContain('Non enregistré.')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('said: a document still answers from the thread', async () => {
    mount({
      emailed: {
        title: 'Envoyé le 08/12/2026',
        body: 'Nos équipes le joignent.',
        thread: 'Ou ici.',
      },
    })
    expect(host.querySelector('.iv-drop')).toBeNull()
    expect(button(EMAILED.go)).toBe(undefined)
    const attach = host.querySelector('.iv-composer button[aria-label]') as HTMLButtonElement | null
    expect(attach?.getAttribute('aria-label')).toBe('Joindre un document')
    const input = host.querySelector('input[type=file][hidden]') as HTMLInputElement | null
    const picked = vi.fn()
    input?.addEventListener('click', picked)
    act(() => attach?.click())
    expect(picked).toHaveBeenCalledTimes(1)
  })
})

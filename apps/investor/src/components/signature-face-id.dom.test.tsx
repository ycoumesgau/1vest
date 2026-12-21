// INV-54 in the app (MOB-04): « Signer avec Face ID » opens the sheet, Face ID signs `core`'s
// challenge, the proof signs the order; the code by e-mail stays the fallback (happy-dom).

import type { FaceIdSigning } from '@1vest/portal/native/face-id'
import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from '@1vest/portal/native/grammar'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Signature } from './signature'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('./journey', () => ({ Journey: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const MESSAGE = `1vest:face-id:v1:sign:${ID}:${'c'.repeat(43)}`
const PROOF = 'p'.repeat(43)

let root: Root | undefined
const posted: string[] = []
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

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  posted.length = 0
  push.mockReset()
  document.body.innerHTML = ''
  asApp(false)
})

const TEXTS = {
  title: 'Récapitulatif et signature',
  signTitle: 'Signer votre bulletin de souscription',
  warning: 'Risque de perte en capital.',
  caption: {
    faceid: 'Vos lectures et votre signature sont enregistrées.',
    android: 'Sur l’application mobile, vous signez avec l’empreinte ou le visage.',
  },
  hint: 'Nous l’envoyons à {{to}}.',
  sent: 'Code envoyé à {{to}}.',
  of: '{{n}} sur {{total}} · {{meta}}',
  unavailable: 'Indisponible',
  failed: 'La signature n’a pas pu être enregistrée.',
  code: {
    invalid: 'Code faux',
    expired: 'Expiré',
    attempts: 'Trois essais',
    short: 'Six chiffres',
  },
}

function render(
  faceId: FaceIdSigning | undefined,
  request = vi.fn(async () => ({ ok: true as const })),
  suspended?: React.ReactNode,
  consent?: { label: string; why: string; whyRead?: string },
  sign: (code: string, agreed?: boolean) => Promise<{ ok: true }> = vi.fn(async () => ({
    ok: true as const,
  })),
  read: { date: string; time: string } | null = { date: '25/11/2026', time: '09:58' },
) {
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
            title: 'Document d’informations clés',
            pages: 2,
            page: 2,
            read,
            meta: 'PDF · 2 pages',
          },
        ]}
        read={vi.fn(async () => ({ ok: true as const }))}
        formHref="/bulletin"
        request={request}
        sign={sign}
        next="/souscrire/x/confirmation"
        mask="c•••@exemple.fr"
        texts={TEXTS}
        journey={{} as never}
        locale="fr"
        faceId={faceId}
        suspended={suspended}
        consent={consent}
      />,
    ),
  )
  return host
}

// The sheet is hosted in the kit's modal layer, outside the page's root: look in the document.
// « Face ID » keeps a non-breaking space (D0 v103); the labels are compared with plain spaces.
const button = (_host: HTMLElement, text: string, within = '') =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (b) => b.textContent?.replace(/\u00a0/g, ' ').trim() === text,
  )
const inSheet = (selector = '') => document.querySelector(`.iv-signsheet${selector}`)
const click = (target: HTMLElement | undefined) =>
  act(async () => {
    target?.click()
  })
const answer = (message: object) =>
  act(async () => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, { detail: JSON.stringify({ tag: BRIDGE_TAG, ...message }) }),
    )
  })
const haptics = () =>
  posted.map((p) => readWebMessage(p)).flatMap((m) => (m?.type === 'haptic' ? [m.kind] : []))
const asked = () =>
  posted.map((p) => readWebMessage(p)).find((m) => m?.type === 'biometric.request') as
    | { id: string; message: string }
    | undefined

type Signed = { ok: true } | { ok: false; status: number }
const phone = (
  sign = vi.fn(async (_m: string, _p: string): Promise<Signed> => ({ ok: true })),
) => ({
  fund: '1vest Capital Europe 3, part A',
  amount: 20_000,
  total: 20_400,
  note: 'Votre signature vous engage : aucun droit de rétractation pour ce fonds.',
  challenge: vi.fn(async () => MESSAGE),
  sign,
})

const CONSENT = {
  label: 'Je signe ce document au nom de la société',
  why: 'Cochez d’abord la case.',
  whyRead: 'Lisez d’abord le document.',
}
const box = (host: HTMLElement) =>
  host.querySelector<HTMLInputElement>('.iv-sign input[type="checkbox"]') ?? undefined
const typeCode = (host: HTMLElement, code: string) =>
  act(() => {
    const first = host.querySelector('.iv-otp input') as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(first, code)
    first.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('the representative’s consent (D1 suite v64, 3 a)', () => {
  it('keeps the box shut until the document is read, and says to read it first', () => {
    const host = render(undefined, undefined, undefined, CONSENT, undefined, null)
    expect(box(host)?.disabled).toBe(true)
    expect((host.textContent ?? '').includes(CONSENT.whyRead)).toBe(true)
  })

  it('holds the gesture before the box is ticked, says why, and asks no code', async () => {
    const request = vi.fn(async () => ({ ok: true as const }))
    const host = render(undefined, request, undefined, CONSENT)
    expect(box(host)?.disabled).toBe(false)
    const gesture = button(host, 'Recevoir le code par e-mail')
    expect(gesture?.getAttribute('aria-disabled')).toBe('true')
    await click(gesture)
    expect(request).toHaveBeenCalledTimes(0)
    expect((host.textContent ?? '').includes(CONSENT.why)).toBe(true)
    // No error is drawn for a gesture that waits on the box.
    expect(host.querySelector('[role="alert"]')).toBe(null)
    await click(box(host))
    await click(button(host, 'Recevoir le code par e-mail'))
    expect(request).toHaveBeenCalledTimes(1)
    expect((host.textContent ?? '').includes(CONSENT.why)).toBe(false)
  })

  it('signs nothing once the box is unticked after the code, and passes the box with it', async () => {
    const sign = vi.fn(async (_code: string, _agreed?: boolean) => ({ ok: true as const }))
    const host = render(undefined, undefined, undefined, CONSENT, sign)
    await click(box(host))
    await click(button(host, 'Recevoir le code par e-mail'))
    await typeCode(host, '123456')
    await click(box(host))
    expect(Boolean(button(host, 'Signer'))).toBe(false)
    expect(sign).toHaveBeenCalledTimes(0)
    await click(box(host))
    await click(button(host, 'Signer'))
    expect(sign).toHaveBeenCalledWith('123456', true)
  })

  it('opens no Face ID sheet before the box is ticked, and signs with the box once it is', async () => {
    asApp(true)
    const signed = phone(
      vi.fn(async (_m: string, _p: string, _agreed?: boolean): Promise<Signed> => ({ ok: true })),
    )
    const host = render(signed, undefined, undefined, CONSENT)
    await click(button(host, 'Signer avec Face ID'))
    expect(inSheet()).toBe(null)
    expect(signed.challenge).toHaveBeenCalledTimes(0)
    await click(box(host))
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(signed.sign).toHaveBeenCalledWith(MESSAGE, PROOF, true)
  })

  it('signs nothing with Face ID when the box is unticked while the phone asks', async () => {
    asApp(true)
    const signed = phone(
      vi.fn(async (_m: string, _p: string, _agreed?: boolean): Promise<Signed> => ({ ok: true })),
    )
    const host = render(signed, undefined, undefined, CONSENT)
    await click(box(host))
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await click(box(host))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(signed.sign).toHaveBeenCalledTimes(0)
  })
})

describe('INV-54 with Face ID', () => {
  it('names no way to sign while a restricted file suspends it (#897, D1 suite v10)', () => {
    const host = render(phone(), undefined, <p id="held">La signature est suspendue</p>)
    expect(Boolean(host.querySelector('#held'))).toBe(true)
    expect(Boolean(button(host, 'Recevoir le code par e-mail'))).toBe(false)
    expect((host.textContent ?? '').includes(TEXTS.caption.faceid)).toBe(false)
  })

  it('keeps the code by e-mail in a browser', () => {
    const host = render(phone())
    expect(Boolean(button(host, 'Recevoir le code par e-mail'))).toBe(true)
    expect(Boolean(button(host, 'Signer avec Face ID'))).toBe(false)
  })

  it('signs with the phone’s proof over core’s challenge, then goes on', async () => {
    asApp(true)
    const signed = phone()
    const host = render(signed)
    await click(button(host, 'Signer avec Face ID'))
    const sheet = inSheet()
    expect(sheet?.textContent?.replace(/\s/g, ' ').includes('20 400,00')).toBe(true)
    // The line on the withdrawal right, under the sheet's buttons, inside its box (D0 v103).
    expect(sheet?.querySelector('.iv-signsheet__face + .iv-signsheet__note')?.textContent).toBe(
      'Votre signature vous engage : aucun droit de rétractation pour ce fonds.',
    )
    expect(sheet?.querySelector('h2')?.id).toBe(sheet?.getAttribute('aria-labelledby'))
    expect(button(host, 'Signer avec Face ID', '.iv-signsheet')?.textContent).toBe(
      'Signer avec Face\u00a0ID',
    )
    // The page's gesture says the sheet it opened.
    expect(button(host, 'Signer avec Face ID', '.iv-sign')?.getAttribute('aria-expanded')).toBe(
      'true',
    )
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    // While Face ID answers, past 300 ms (D0 v103), the button is busy and the sheet says so.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect([
      button(host, 'Signer avec Face ID', '.iv-signsheet')?.getAttribute('aria-busy'),
      inSheet('__status')?.textContent,
      button(host, 'Recevoir un code par e-mail', '.iv-signsheet')?.getAttribute('aria-disabled'),
    ]).toEqual(['true', 'Face\u00a0ID en cours…', 'true'])
    expect(signed.challenge).toHaveBeenCalledTimes(1)
    const request = asked()
    expect(request?.message).toBe(MESSAGE)
    await answer({ type: 'biometric.result', id: request?.id, ok: true, proof: PROOF })
    expect(signed.sign).toHaveBeenCalledWith(MESSAGE, PROOF)
    expect(inSheet('__msg--ok') !== null).toBe(true)
    // The signature's haptic once `core` has signed, never on Face ID alone.
    expect(haptics()).toEqual(['signature'])
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    expect(push).toHaveBeenCalledWith('/souscrire/x/confirmation')
  })

  it('stays open when Face ID is cancelled, and says a failure with the same choice', async () => {
    asApp(true)
    const signed = phone()
    const host = render(signed)
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: false, reason: 'cancelled' })
    expect(inSheet(' [role="alert"]')).toBe(null)
    expect(Boolean(button(host, 'Signer avec Face ID', '.iv-signsheet'))).toBe(true)
    posted.length = 0
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: false, reason: 'failed' })
    expect(inSheet(' [role="alert"]') !== null).toBe(true)
    expect(signed.sign).not.toHaveBeenCalled()
    expect(haptics()).toEqual([])
    expect(push).not.toHaveBeenCalled()
  })

  it('closes on a refusal of core, the page saying the signature failed', async () => {
    asApp(true)
    const refused = phone(vi.fn(async (): Promise<Signed> => ({ ok: false, status: 409 })))
    refused.challenge.mockResolvedValueOnce(null as never)
    const host = render(refused)
    const banner = () => host.textContent?.includes(TEXTS.failed) === true
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    // No challenge: no Face ID asked, the sheet closed, never « Face ID ne vous a pas reconnu ».
    expect([asked(), inSheet(), banner()]).toEqual([undefined, null, true])
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(refused.sign).toHaveBeenCalledTimes(1)
    expect(inSheet()).toBe(null)
    // `core`'s 409 is said by its class, not « try again » (#897 lot E).
    expect(host.textContent?.includes('pas possible dans la situation actuelle')).toBe(true)
    expect(haptics()).toEqual(['error', 'error'])
    expect(push).not.toHaveBeenCalled()
  })

  it('says why core refused the challenge: the phone’s ten an hour, no Face ID asked (#897)', async () => {
    asApp(true)
    const refused = phone()
    refused.challenge.mockResolvedValueOnce(429 as never)
    const host = render(refused)
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    expect([asked(), inSheet()]).toEqual([undefined, null])
    expect(host.textContent?.includes('limite')).toBe(true)
    expect(host.textContent?.includes(TEXTS.failed)).toBe(false)
    expect(refused.sign).not.toHaveBeenCalled()
    // Face ID would be refused again within the hour: the page's code alone (#897).
    expect(button(host, 'Signer avec Face ID')).toBe(undefined)
  })

  it('closes when the phone has no secret, as a refusal', async () => {
    asApp(true)
    const signed = phone()
    const host = render(signed)
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: false, reason: 'unavailable' })
    expect(inSheet()).toBe(null)
    expect(host.textContent?.includes(TEXTS.failed)).toBe(true)
    expect(signed.sign).not.toHaveBeenCalled()
  })

  it('holds the sheet, and asks nothing again, while core or Face ID answers', async () => {
    asApp(true)
    let answerCore: (m: string) => void = () => {}
    const signed = phone()
    signed.challenge.mockImplementation(() => new Promise<string>((r) => (answerCore = r)))
    const request = vi.fn(async () => ({ ok: true as const }))
    const host = render(signed, request)
    await click(button(host, 'Signer avec Face ID'))
    const faceId = button(host, 'Signer avec Face ID', '.iv-signsheet')
    // Two taps before React renders: one challenge.
    await act(async () => {
      faceId?.click()
      faceId?.click()
    })
    expect(signed.challenge).toHaveBeenCalledTimes(1)
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    const scrim = document.querySelector('.iv-scrim')
    await act(async () => {
      scrim?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    await click(button(host, 'Recevoir un code par e-mail', '.iv-signsheet'))
    expect([inSheet() !== null, request.mock.calls.length]).toEqual([true, 0])
    // Once core answers, Face ID is asked: the act goes on.
    await act(async () => answerCore(MESSAGE))
    expect(asked()?.message).toBe(MESSAGE)
  })

  it('falls back to the code by e-mail from the sheet', async () => {
    asApp(true)
    const request = vi.fn(async () => ({ ok: true as const, to: 'c•••@exemple.fr' }))
    const host = render(phone(), request)
    await click(button(host, 'Signer avec Face ID'))
    await click(button(host, 'Recevoir un code par e-mail', '.iv-signsheet'))
    expect(inSheet()).toBe(null)
    expect(request).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.iv-sign__code') !== null).toBe(true)
  })

  it('signs with the code by e-mail in a browser, then goes on to the confirmation', async () => {
    const request = vi.fn(async () => ({ ok: true as const, to: 'c•••@exemple.fr' }))
    const host = render(undefined, request)
    await click(button(host, 'Recevoir le code par e-mail'))
    const input = host.querySelector<HTMLInputElement>('.iv-sign__code input') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      set?.call(input, '123456')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button(host, 'Signer'))
    expect(push).toHaveBeenCalledWith('/souscrire/x/confirmation')
  })

  it('names the fingerprint or the face in the Android app, on the block and the sheet', async () => {
    asApp(true)
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Chrome/131 OnevestDemoApp/0.1.0',
    })
    const host = render(phone())
    await click(button(host, 'Signer avec l’empreinte ou le visage'))
    expect(Boolean(button(host, 'Signer avec l’empreinte ou le visage', '.iv-signsheet'))).toBe(
      true,
    )
    expect(host.textContent?.includes('Face ID')).toBe(false)
  })

  it('says Android’s words in the caption of the Android app without its secret', () => {
    asApp(true)
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Chrome/131 OnevestDemoApp/0.1.0',
    })
    const host = render(undefined)
    expect(host.textContent?.includes(TEXTS.caption.android)).toBe(true)
    expect(Boolean(button(host, 'Recevoir le code par e-mail'))).toBe(true)
  })
})

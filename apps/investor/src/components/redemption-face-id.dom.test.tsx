// INV-26 in the app (D1 v256 `MRachatFaceId`, `MRachatConfirmerFaceId`, `MRachatFaceIdEtats`,
// #641), in a DOM (happy-dom): the box's gesture, the kit's sign sheet with the request's rows,
// the phone's proof over `core`'s challenge for that very act, its waiting line, the done state
// and « Voir ma demande », 1vest refusing Face ID, the code by e-mail in the same sheet, and
// nothing of it in a browser.

import { keys, t } from '@1vest/i18n'
import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from '@1vest/portal/native/grammar'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scaledText } from '@/lib/redemption'
import { texts } from '@/lib/text'
import { ConfirmPrepared, RedemptionForm } from './redemption'
import type { RedemptionFaceId } from './redemption-face-id'
import { sheetFigures } from './redemption-rows'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
const actions = vi.hoisted(() => ({
  askRedemptionCode: vi.fn(),
  confirmRedemption: vi.fn(),
  askRedemption: vi.fn(),
  cancelRedemption: vi.fn(),
  redemptionChallenge: vi.fn(),
  askRedemptionWithFaceId: vi.fn(),
  confirmRedemptionWithFaceId: vi.fn(),
}))
vi.mock('@/lib/redemption-actions', () => actions)

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const HOLDER = '5e2b1c3d-4a5f-4b6c-9d7e-8f9a0b1c2d3e'
const REQUEST = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const CLASS = '0b9c6a7e-1d2f-4e3a-9b8c-7d6e5f4a3b2c'
const PROOF = 'p'.repeat(43)
const MESSAGE = `1vest:face-id:v1:redemption:${'a'.repeat(43)}:${'c'.repeat(43)}`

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
  refresh.mockReset()
  for (const f of Object.values(actions)) f.mockReset()
  document.body.innerHTML = ''
  asApp(false)
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const plain = (node: Element | null | undefined) => node?.textContent?.replace(/[  ]/g, ' ').trim()
const button = (name: string, within = '') =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (b) => plain(b) === name,
  )
const sheet = (selector = '') => document.querySelector(`.iv-signsheet${selector}`)
const click = (target: HTMLElement | null | undefined) =>
  act(async () => {
    if (!target) throw new Error('nothing to click')
    target.click()
  })
const asked = () =>
  posted.map((p) => readWebMessage(p)).find((m) => m?.type === 'biometric.request') as
    | { id: string; message: string }
    | undefined
const answer = (message: object) =>
  act(async () => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, { detail: JSON.stringify({ tag: BRIDGE_TAG, ...message }) }),
    )
  })
const pairs = () => {
  const dt = [...document.querySelectorAll('.iv-signsheet dt')].map(plain)
  const dd = [...document.querySelectorAll('.iv-signsheet dd')].map(plain)
  return dt.map((label, i) => [label, dd[i]])
}

const TEXTS = Object.fromEntries(
  keys.filter((k) => k.startsWith('inv.rach.')).map((k) => [k, t(k, 'fr')]),
)
const fund = { label: 'Fonds et part', value: '1vest Capital Europe 3, part A' }
const after = [
  { label: 'Centralisation', value: 'Jeudi 31/12/2026 à 17 h' },
  { label: 'Compte crédité', value: 'FR76 •••• 017 (fictif), à votre nom' },
]
const faceId = (before: RedemptionFaceId['before']): RedemptionFaceId => ({
  before,
  after,
  texts: {
    face: { faceid: 'Confirmer avec Face ID', android: 'Confirmer avec l’empreinte ou le visage' },
    failed: {
      faceid: 'Face ID ne vous a pas reconnue. Réessayez, ou recevez un code par e-mail.',
      android: 'Votre empreinte ou votre visage n’a pas été reconnu.',
    },
    refused: {
      faceid: t('inv.rach.app.refused', 'fr'),
      android: t('inv.rach.app.refused.android', 'fr'),
    },
    done: {
      faceid:
        'Demande confirmée avec Face ID le {{date}} à {{time}}. Vous pouvez l’annuler jusqu’au 31/12/2026 à 17 h.',
      android: 'Demande confirmée avec votre empreinte ou votre visage le {{date}} à {{time}}.',
    },
    title: t('inv.rach.app.title', 'fr'),
    doneTitle: t('inv.rach.app.done.title', 'fr'),
    note: 'Vous pourrez annuler votre demande jusqu’au 31/12/2026 à 17 h. Votre confirmation est enregistrée avec sa date et son heure.',
    saving: t('inv.rach.app.saving', 'fr'),
    see: t('inv.rach.app.see', 'fr'),
    sending: 'Envoi du code à c•••••@exemple.fr…',
    codeFailed: 'Le code n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.',
  },
})
const PREPARED = faceId([
  { label: 'Préparée par', value: 'Julien Abadie, votre conseiller, le 26/11/2026' },
  fund,
  { label: 'Parts à racheter', value: '50 parts sur 331' },
  { label: 'Montant estimé', value: '7 925,50 €Estimation' },
])

const prepared = (withFaceId = true) =>
  mount(
    <ConfirmPrepared
      requestId={REQUEST}
      holderId={HOLDER}
      texts={TEXTS}
      locale="fr"
      deadline="Pour la centralisation du jeudi 31/12/2026, confirmez avant le lundi 30/11/2026 au soir."
      writeHref="/profil/conseiller"
      adviser="Julien Abadie"
      mask="c•••••@exemple.fr"
      faceId={withFaceId ? PREPARED : undefined}
    />,
  )
const own = () =>
  mount(
    <RedemptionForm
      terms={{
        holderId: HOLDER,
        shareClassId: CLASS,
        unitDecimals: 3,
        rounding: 'down',
        availableScaled: 126_175,
        availableValue: 2_000_000,
        heldScaled: 126_175,
        nav: { date: '2026-11-13', value: '158.510000' },
        cancelUntil: 'jeudi 31/12/2026',
        navDate: '13/11/2026',
        navText: '158,51 €',
      }}
      texts={TEXTS}
      locale="fr"
      know={null}
      faceId={faceId([fund])}
    />,
  )
const faceIdIn = (within: string) => button('Confirmer avec Face ID', within)

describe('INV-26 in a browser', () => {
  it('keeps the code by e-mail, with no sheet, whatever the page gives', async () => {
    prepared()
    expect(faceIdIn('')).toBe(undefined)
    expect(Boolean(button('Recevoir le code par e-mail'))).toBe(true)
    // D1 v250 `RachatConfirmerAvantCode`: the app's way, beside the button.
    expect(plain(button('Recevoir le code par e-mail')?.nextElementSibling)).toBe(
      'Sur l’application mobile, vous confirmez avec Face ID.',
    )
    expect(sheet()).toBe(null)
  })
})

describe('INV-26 in the app, the request her adviser prepared (MRachatConfirmerFaceId)', () => {
  it('in the box, who prepared it and the gesture; the sheet with its rows', async () => {
    asApp(true)
    prepared()
    const box = document.querySelector('section[aria-labelledby="h-conf"]')
    expect(plain(box?.querySelector('.iv-t-subhead'))).toBe(
      'Votre conseiller, Julien Abadie, a préparé cette demande. Elle ne part que si vous la confirmez.',
    )
    expect(button('Recevoir le code par e-mail')).toBe(undefined)
    const open = faceIdIn('.iv-sign__face')
    await click(open)
    expect(open?.getAttribute('aria-expanded')).toBe('true')
    expect(plain(sheet(' h2'))).toBe('Confirmer votre demande de rachat')
    expect(pairs()).toEqual([
      ['Préparée par', 'Julien Abadie, votre conseiller, le 26/11/2026'],
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts à racheter', '50 parts sur 331'],
      ['Montant estimé', '7 925,50 €Estimation'],
      ['Centralisation', 'Jeudi 31/12/2026 à 17 h'],
      ['Compte crédité', 'FR76 •••• 017 (fictif), à votre nom'],
    ])
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Confirmer avec Face ID',
      'Recevoir un code par e-mail',
    ])
    expect(plain(sheet('__note'))).toBe(PREPARED.texts.note)
  })

  it('confirms it with the proof over core’s challenge for it, then « Voir ma demande »', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(MESSAGE)
    let saved: (v: { ok: boolean; id?: string }) => void = () => undefined
    actions.confirmRedemptionWithFaceId.mockReturnValue(
      new Promise((resolve) => {
        saved = resolve
      }),
    )
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(actions.redemptionChallenge).toHaveBeenCalledWith(HOLDER, { requestId: REQUEST })
    expect(asked()?.message).toBe(MESSAGE)
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(actions.confirmRedemptionWithFaceId).toHaveBeenCalledWith(
      HOLDER,
      REQUEST,
      MESSAGE,
      PROOF,
    )
    // Past 300 ms, the buttons give way to the waiting line (D1 v256, as v254).
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    const line = sheet('__msg[role="status"]')
    expect(plain(line)).toBe('Enregistrement de votre demande…')
    expect(line?.querySelector('.iv-spinner--sm') !== null).toBe(true)
    expect(sheet('__face')).toBe(null)
    await act(async () => saved({ ok: true, id: REQUEST }))
    expect(plain(sheet(' h2'))).toBe('Votre demande de rachat')
    const done = plain(sheet('__msg--ok'))
    expect(done?.startsWith('Demande confirmée avec Face ID le ')).toBe(true)
    expect(done?.endsWith('Vous pouvez l’annuler jusqu’au 31/12/2026 à 17 h.')).toBe(true)
    // The rows first, then the line (D1 v256), and the note gone.
    const order = [...(sheet()?.children ?? [])].map((e) => e.className)
    expect(order.indexOf('iv-kv') < order.findIndex((c) => c.includes('msg--ok'))).toBe(true)
    expect(sheet('__note')).toBe(null)
    const see = button('Voir ma demande', '.iv-signsheet')
    expect(see?.classList.contains('iv-button--primary')).toBe(true)
    await click(see)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(sheet()).toBe(null)
  })

  it('refused by 1vest: the sheet says so, the code by e-mail in the same sheet', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(null)
    actions.askRedemptionCode.mockResolvedValue({
      ok: true,
      value: { to: 'c•••••@exemple.fr', expiresAt: '2026-11-27T17:52:00Z' },
    })
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(plain(sheet('__msg[role="alert"]'))).toBe(
      t('inv.rach.app.refused', 'fr').replace(/\u00a0/g, ' '),
    )
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Recevoir un code par e-mail',
    ])
    expect(actions.confirmRedemptionWithFaceId).not.toHaveBeenCalled()
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(actions.askRedemptionCode).toHaveBeenCalledWith(HOLDER, { requestId: REQUEST })
    expect(sheet(' .iv-sign__code .iv-otp') !== null).toBe(true)
    expect(plain(sheet(' .iv-sign__hint'))).toBe(
      'Code envoyé à c•••••@exemple.fr, valable 10 minutes. Trois essais. Renvoyer le code',
    )
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Confirmer ma demande',
      'Confirmer avec Face ID',
    ])
    // « Confirmer avec Face ID » from the code asks Face ID again, then waits as drawn.
    actions.redemptionChallenge.mockResolvedValue(MESSAGE)
    actions.confirmRedemptionWithFaceId.mockReturnValue(new Promise(() => undefined))
    await click(button('Confirmer avec Face ID', '.iv-signsheet__face'))
    expect(actions.redemptionChallenge).toHaveBeenCalledTimes(2)
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(plain(sheet('__msg[role="status"]'))).toBe('Enregistrement de votre demande…')
    expect(sheet(' .iv-sign__code')).toBe(null)
    expect(sheet('__face')).toBe(null)
  })

  it('a request core says is no longer open: no code offered, the page says it moved (#897)', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(409)
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(sheet()).toBe(null)
    expect(document.body.textContent?.replace(/\u00a0/g, ' ')).toContain(
      t('inv.rach.changed', 'fr').replace(/\u00a0/g, ' '),
    )
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(actions.askRedemptionCode).not.toHaveBeenCalled()
  })

  it('the phone’s hour of Face ID spent (429): the sheet says it, the code alone (#897)', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(429)
    actions.askRedemptionCode.mockResolvedValue({
      ok: true,
      value: { to: 'c•••••@exemple.fr', expiresAt: '2026-11-27T17:52:00Z' },
    })
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(plain(sheet('__msg[role="alert"]'))).toBe(
      t('ui.refusal.limit', 'fr').replace(/\u00a0/g, ' '),
    )
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Recevoir un code par e-mail',
    ])
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    // The code sent: « Confirmer avec Face ID » is not offered again, it would be refused.
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Confirmer ma demande',
    ])
    expect(actions.redemptionChallenge).toHaveBeenCalledTimes(1)
  })

  it('her profile does not confirm it (403): no sheet, no gesture, the page says why (#897)', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(403)
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(sheet()).toBe(null)
    const said = document.body.textContent?.replace(/\u00a0/g, ' ') ?? ''
    expect(said.includes(t('ui.refusal.forbidden', 'fr').replace(/\u00a0/g, ' '))).toBe(true)
    expect(faceIdIn('.iv-sign__face')?.getAttribute('aria-disabled')).toBe('true')
    expect(actions.askRedemptionCode).not.toHaveBeenCalled()
  })

  it('a code refused: its label stays above the banner, in the sheet (D1 v250)', async () => {
    asApp(true)
    actions.askRedemptionCode.mockResolvedValue({
      ok: true,
      value: { to: 'c•••••@exemple.fr', expiresAt: '2026-11-27T17:52:00Z' },
    })
    actions.confirmRedemption.mockResolvedValue({
      ok: false,
      status: 400,
      fields: { code: 'expired' },
    })
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    const otp = sheet(' .iv-otp input') as HTMLInputElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      set?.call(otp, '123456')
      otp.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Confirmer ma demande', '.iv-signsheet'))
    const block = sheet(' .iv-sign__code')
    expect(plain(block?.firstElementChild)).toBe('Code reçu par e-mail')
    expect(block?.querySelector('.iv-banner') !== null).toBe(true)
  })

  it('the hour’s cap of codes: Face ID stays her way, in the box and in the sheet', async () => {
    asApp(true)
    actions.askRedemptionCode.mockResolvedValue({ ok: false, status: 429 })
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(sheet(' .iv-banner') !== null).toBe(true)
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Confirmer avec Face ID',
    ])
    // The box's gesture behind it stays open too.
    const gesture = faceIdIn('.iv-sign__face')
    expect(Boolean(gesture) && gesture?.getAttribute('aria-disabled') !== 'true').toBe(true)
  })

  it('the code not sent: the failure and « Renvoyer le code » (D1 v254)', async () => {
    asApp(true)
    let sent: (v: { ok: boolean; status: number }) => void = () => undefined
    actions.askRedemptionCode.mockReturnValue(
      new Promise((resolve) => {
        sent = resolve
      }),
    )
    prepared()
    await click(faceIdIn('.iv-sign__face'))
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    // While it leaves, where it goes (D1 v254 `MFeuilleAttenteEtats`).
    expect(plain(sheet('__msg[role="status"]'))).toBe(PREPARED.texts.sending)
    await act(async () => sent({ ok: false, status: 503 }))
    expect(plain(sheet('__msg[role="alert"]'))).toBe(PREPARED.texts.codeFailed)
    expect([...document.querySelectorAll('.iv-signsheet__face button')].map(plain)).toEqual([
      'Renvoyer le code',
      'Confirmer avec Face ID',
    ])
  })
})

describe('INV-26 in the app, her own request (MRachatFaceId)', () => {
  it('her figures no longer open (409 on the challenge): the page says it moved (#897)', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(409)
    own()
    await click(document.querySelector<HTMLInputElement>('input[type="radio"]'))
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(sheet()).toBe(null)
    const said = document.body.textContent?.replace(/\u00a0/g, ' ') ?? ''
    expect(said.includes(t('inv.rach.changed', 'fr').replace(/\u00a0/g, ' '))).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('her profile does not ask it (403): the page says why, the gesture held (#897)', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(403)
    own()
    await click(document.querySelector<HTMLInputElement>('input[type="radio"]'))
    await click(faceIdIn('.iv-sign__face'))
    await click(faceIdIn('.iv-signsheet'))
    expect(sheet()).toBe(null)
    const said = document.body.textContent?.replace(/\u00a0/g, ' ') ?? ''
    expect(said.includes(t('ui.refusal.forbidden', 'fr').replace(/\u00a0/g, ' '))).toBe(true)
    expect(faceIdIn('.iv-sign__face')?.getAttribute('aria-disabled')).toBe('true')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('asks the challenge for her very figures, and opens her new request', async () => {
    asApp(true)
    actions.redemptionChallenge.mockResolvedValue(MESSAGE)
    actions.askRedemptionWithFaceId.mockResolvedValue({ ok: true, id: 'r-9' })
    own()
    const open = faceIdIn('.iv-sign__face')
    // Nothing asked yet: the gesture waits for her figures.
    expect(open?.getAttribute('aria-disabled')).toBe('true')
    await click(document.querySelector<HTMLInputElement>('input[type="radio"]'))
    expect(plain(document.querySelector('section[aria-labelledby="h-conf"] .iv-t-subhead'))).toBe(
      'Vous demandez le rachat de 126,175 parts.',
    )
    await click(faceIdIn('.iv-sign__face'))
    expect(pairs()).toEqual([
      ['Fonds et part', '1vest Capital Europe 3, part A'],
      ['Parts à racheter', '126,175 parts sur 126,175'],
      ['Montant estimé', '20 000,00 €Estimation'],
      ['Centralisation', 'Jeudi 31/12/2026 à 17 h'],
      ['Compte crédité', 'FR76 •••• 017 (fictif), à votre nom'],
    ])
    await click(faceIdIn('.iv-signsheet'))
    const ask = { shareClassId: CLASS, kind: 'all' }
    expect(actions.redemptionChallenge).toHaveBeenCalledWith(HOLDER, { ask })
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(actions.askRedemptionWithFaceId).toHaveBeenCalledWith(HOLDER, ask, MESSAGE, PROOF)
    await click(button('Voir ma demande', '.iv-signsheet'))
    expect(push).toHaveBeenCalledWith('/portefeuille/rachats/r-9')
  })
})

describe('the request’s figures in the sheet (sheetFigures)', () => {
  const x = texts('fr')
  const units = (scaled: number) => scaledText(scaled, 3, x)
  const show = (rows: { label: string; value: ReactNode }[]) =>
    mount(
      <dl className="iv-signsheet">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>,
    )
  const base = {
    currency: 'EUR',
    position: { heldScaled: 331_000 },
    unitsScaled: 50_000,
    amount: null,
  }

  it('in units: the units asked of those held, then the amount estimated', () => {
    show(
      sheetFigures(
        { ...base, kind: 'units', estimate: { unitsScaled: 50_000, amount: 792_550 } } as never,
        x,
        units,
      ),
    )
    expect(pairs()).toEqual([
      ['Parts à racheter', '50 parts sur 331'],
      ['Montant estimé', '7 925,50 €Estimation'],
    ])
  })

  it('in euros: the amount asked, then the units estimated', () => {
    show(
      sheetFigures(
        {
          ...base,
          kind: 'amount',
          amount: 800_000,
          unitsScaled: null,
          estimate: { unitsScaled: 50_470, amount: 800_000 },
        } as never,
        x,
        units,
      ),
    )
    expect(pairs()).toEqual([
      ['Montant demandé', '8 000,00 €'],
      ['Parts estimées', 'Environ 50,47 parts sur 331Estimation'],
    ])
  })
})

// Face ID in the app for INV-57's mandate and INV-48's file (D1 v239 `MReglementMandatFaceId`,
// `MRecapDossierFaceId` and their states, #455), in a DOM (happy-dom): the sheet each opens, the
// phone's proof over `core`'s challenge, the done state with its button, the code by e-mail in
// the same sheet, and nothing of it in a browser.

import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from '@1vest/portal/native/grammar'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type FileFaceId, Recap, type RecapTexts } from './file/recap'
import type { JourneyTexts } from './journey'
import { type MandateFaceId, PaymentPanel } from './payment-panel'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
vi.mock('./app-card', () => ({ cardBack: vi.fn() }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const PROOF = 'p'.repeat(43)
const MANDATE = `1vest:face-id:v1:mandate:${ID}:${'c'.repeat(43)}`
const FILE = `1vest:face-id:v1:file:${ID}:${'c'.repeat(43)}`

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
  document.body.innerHTML = ''
  asApp(false)
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const plain = (node: Element | null | undefined) => node?.textContent?.replace(/ /g, ' ').trim()
const button = (name: string, within = '') =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (b) => plain(b) === name,
  )
const sheet = (selector = '') => document.querySelector(`.iv-signsheet${selector}`)
const click = (target: HTMLElement | undefined) =>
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
const typeCode = (value: string) =>
  act(() => {
    const input = document.querySelector<HTMLInputElement>('.iv-signsheet .iv-sign__code input')
    if (!input) throw new Error('no code field')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

// INV-57 -------------------------------------------------------------------------------------

const PANEL_TEXTS = {
  ribFailed: 'RIB indisponible',
  failed: 'Le changement n’a pas pu être enregistré.',
  toTransfer: { title: 'Virement', body: '', units: '', keep: '', go: '', done: '' },
  toDebit: {
    title: 'Régler par prélèvement',
    body: 'Votre compte sera prélevé.',
    mandate: 'Votre mandat de prélèvement',
    rows: [{ label: 'Référence du mandat', value: 'Attribuée à la signature' }],
    only: 'Vous signez seulement ce mandat, avec un code reçu par e-mail.',
    keep: 'Garder le virement',
    code: 'Recevoir le code par e-mail',
    unavailable: 'Indisponible',
  },
  code: {
    title: 'Signer votre mandat de prélèvement',
    body: 'Saisissez le code que nous venons de vous envoyer.',
    label: 'Code reçu par e-mail',
    sent: 'Code envoyé à {{to}}.',
    back: 'Retour',
    sign: 'Signer le mandat',
    invalid: 'Code faux',
    expired: 'Expiré',
    attempts: 'Trois essais',
    short: 'Six chiffres',
  },
  signed: { title: 'Mandat de prélèvement signé', body: 'Vous n’avez plus de virement à faire.' },
}

function mandate(
  sign = vi.fn(async (_m: string, _p: string) => ({ ok: true as boolean })),
  device = true,
) {
  const faceId: MandateFaceId = {
    challenge: vi.fn(async () => MANDATE),
    sign: async (m, p) =>
      (await sign(m, p)).ok
        ? { ok: true, reference: 'MANDAT-DEMO-2026-00041', debitOn: 'Mardi 01/12/2026' }
        : { ok: false, status: 409 },
    texts: {
      title: 'Signer votre mandat de prélèvement',
      rows: [
        { label: 'Créancier', value: 'FCPR 1vest Capital Europe 3' },
        { label: 'Identifiant du créancier (fictif)', value: 'FR00 ZZZ DEMO00' },
      ],
      note: 'Vous signez seulement ce mandat. Votre bulletin de souscription ne change pas.',
      failed: {
        faceid: 'Face ID ne vous a pas reconnue. Réessayez, ou recevez un code par e-mail.',
        android: 'Votre empreinte ou votre visage n’a pas été reconnu.',
      },
      doneTitle: 'Votre mandat de prélèvement',
      done: {
        faceid: 'Mandat signé avec Face ID le {{date}} à {{time}}.',
        android: 'Mandat signé avec votre empreinte ou votre visage le {{date}} à {{time}}.',
      },
      reference: 'Mandat',
      referenceValue: '{{reference}} (fictif)',
      account: { label: 'Compte prélevé', value: 'FR76 •••• 017 (fictif)' },
      date: 'Date du prélèvement',
      close: 'Fermer',
      sending: 'Envoi du code à c•••••@exemple.fr…',
      codeFailed: 'Le code n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.',
      resend: 'Renvoyer le code',
    },
  }
  const requestCode = vi.fn(async () => ({ ok: true as const, to: 'c•••@exemple.fr' }))
  const toDebit = vi.fn(async (_code: string) => ({ ok: true as const }))
  const panel = (switchTo: 'transfer' | 'direct_debit') => (
    <PaymentPanel
      card={{
        title: 'Règlement par virement',
        status: { tone: 'warning', label: 'Attendu' },
        amount: '20 400,00 €',
      }}
      switchTo={switchTo}
      rib={null}
      ribFailed={false}
      toTransfer={vi.fn(async () => ({ ok: true as const }))}
      requestCode={requestCode}
      toDebit={toDebit}
      faceId={device ? faceId : undefined}
      texts={PANEL_TEXTS}
      locale="fr"
    />
  )
  mount(panel('direct_debit'))
  // The page as `core`'s answer refreshes it: the debit no longer offered.
  const refreshed = () => act(() => root?.render(panel('transfer')))
  return { faceId, sign, requestCode, toDebit, refreshed }
}
const toDebitButton = () => button('Régler par prélèvement', '.iv-pay')

describe('INV-57 with Face ID (D1 v239 MReglementMandatFaceId)', () => {
  it('keeps the Dialog and its code in a browser', async () => {
    mandate()
    await click(toDebitButton())
    expect(sheet()).toBe(null)
    expect(plain(document.querySelector('[role="dialog"] h2'))).toBe('Régler par prélèvement')
    expect(toDebitButton()?.hasAttribute('aria-expanded')).toBe(false)
  })

  it('keeps the Dialog in the app when core names no signing device (Face ID off)', async () => {
    asApp(true)
    mandate(undefined, false)
    await click(toDebitButton())
    expect(sheet()).toBe(null)
    expect(plain(document.querySelector('[role="dialog"] h2'))).toBe('Régler par prélèvement')
  })

  it('signs the mandate with the phone’s proof, then says it and closes with « Fermer »', async () => {
    asApp(true)
    const { faceId, sign } = mandate()
    await click(toDebitButton())
    expect(toDebitButton()?.getAttribute('aria-expanded')).toBe('true')
    expect(plain(sheet(' h2'))).toBe('Signer votre mandat de prélèvement')
    expect([...document.querySelectorAll('.iv-signsheet dt')].map(plain)).toEqual([
      'Créancier',
      'Identifiant du créancier (fictif)',
    ])
    expect(plain(sheet('__note'))).toBe(faceId.texts.note)
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    expect(asked()?.message).toBe(MANDATE)
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(sign).toHaveBeenCalledWith(MANDATE, PROOF)
    expect(plain(sheet(' h2'))).toBe('Votre mandat de prélèvement')
    expect(plain(sheet('__msg--ok'))?.startsWith('Mandat signé avec Face ID le ')).toBe(true)
    expect([...document.querySelectorAll('.iv-signsheet dd')].map(plain)).toEqual([
      'MANDAT-DEMO-2026-00041 (fictif)',
      'FR76 •••• 017 (fictif)',
      'Mardi 01/12/2026',
    ])
    expect(sheet('__note')).toBe(null)
    // The sheet waits for « Fermer »: nothing moves on its own.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    expect([sheet() !== null, refresh.mock.calls.length]).toEqual([true, 0])
    await click(button('Fermer', '.iv-signsheet'))
    expect(sheet()).toBe(null)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(document.body.textContent?.includes('Mandat de prélèvement signé')).toBe(true)
  })

  it('keeps its signed state when the page, refreshed, no longer offers the debit', async () => {
    asApp(true)
    const { refreshed } = mandate()
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    refreshed()
    expect(plain(sheet(' h2'))).toBe('Votre mandat de prélèvement')
    expect([...document.querySelectorAll('.iv-signsheet dd')].map(plain)[0]).toBe(
      'MANDAT-DEMO-2026-00041 (fictif)',
    )
    const close = button('Fermer', '.iv-signsheet')
    expect(close?.classList.contains('iv-button--secondary')).toBe(true)
    await click(close)
    expect(sheet()).toBe(null)
    expect(document.body.textContent?.includes('Mandat de prélèvement signé')).toBe(true)
  })

  it('changes nothing under 300 ms, then says Face ID is asked (D0 v103)', async () => {
    asApp(true)
    mandate()
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    expect(sheet('__status')).toBe(null)
    expect(button('Signer avec Face ID', '.iv-signsheet')?.hasAttribute('aria-busy')).toBe(false)
    // Held already: Escape does not close it.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(sheet() !== null).toBe(true)
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(plain(sheet('__status'))).toBe('Face ID en cours…')
  })

  it('says the signature is being recorded while core records it (D0 v103)', async () => {
    asApp(true)
    let answerCore: (v: { ok: boolean }) => void = () => {}
    mandate(vi.fn(() => new Promise<{ ok: boolean }>((r) => (answerCore = r))))
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(plain(sheet('__status'))).toBe('Enregistrement de la signature…')
    await act(async () => answerCore({ ok: true }))
    expect(plain(sheet(' h2'))).toBe('Votre mandat de prélèvement')
  })

  it('holds the sheet while core checks the code by e-mail', async () => {
    asApp(true)
    let answerCore: (v: { ok: true }) => void = () => {}
    const { toDebit } = mandate()
    toDebit.mockImplementationOnce(() => new Promise((r) => (answerCore = r)))
    await click(toDebitButton())
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    await typeCode('123456')
    expect(toDebit).toHaveBeenCalledWith('123456')
    // « Retour » would offer Face ID again while the code may still sign the mandate.
    expect(button('Retour', '.iv-signsheet')?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document
        .querySelector('.iv-scrim')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(sheet() !== null).toBe(true)
    await act(async () => answerCore({ ok: true }))
    expect(sheet()).toBe(null)
  })

  it('says Face ID failed with the page’s words, the same choice kept', async () => {
    asApp(true)
    const { sign } = mandate()
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: false, reason: 'failed' })
    expect(plain(sheet(' [role="alert"]'))).toBe(
      'Face ID ne vous a pas reconnue. Réessayez, ou recevez un code par e-mail.',
    )
    expect(Boolean(button('Réessayer avec Face ID', '.iv-signsheet'))).toBe(true)
    expect(sign).not.toHaveBeenCalled()
  })

  it('closes on a refusal of core, the page saying the change failed', async () => {
    asApp(true)
    mandate(vi.fn(async () => ({ ok: false })))
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(sheet()).toBe(null)
    // `core`'s 409 is said by its class, not « try again » (#897 lot E).
    expect(document.body.textContent?.includes('pas possible dans la situation actuelle')).toBe(
      true,
    )
    expect(document.body.textContent?.includes(PANEL_TEXTS.failed)).toBe(false)
  })

  it('says why core refused the challenge: the phone’s ten an hour (#897)', async () => {
    asApp(true)
    const { faceId } = mandate()
    ;(faceId.challenge as ReturnType<typeof vi.fn>).mockResolvedValueOnce(429)
    await click(toDebitButton())
    await click(button('Signer avec Face ID', '.iv-signsheet'))
    expect([asked(), sheet()]).toEqual([undefined, null])
    expect(document.body.textContent?.includes('limite fixée par la démonstration')).toBe(true)
    expect(document.body.textContent?.includes(PANEL_TEXTS.failed)).toBe(false)
    // Face ID would be refused again within the hour: the page's code alone (#897).
    await click(toDebitButton())
    expect(sheet()).toBe(null)
    expect(button('Signer avec Face ID')).toBe(undefined)
  })

  it('says where the code goes while it is sent, then offers to send it again (D1 v254)', async () => {
    asApp(true)
    let send: (v: { ok: boolean; to?: string }) => void = () => {}
    const { requestCode } = mandate()
    requestCode.mockImplementationOnce(() => new Promise((r) => (send = r)) as never)
    await click(toDebitButton())
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(plain(sheet(' .iv-signsheet__msg[role="status"]'))).toBe(
      'Envoi du code à c•••••@exemple.fr…',
    )
    expect(sheet(' .iv-signsheet__msg .iv-spinner--sm') !== null).toBe(true)
    await act(async () => send({ ok: false }))
    expect(
      plain(sheet(' .iv-signsheet__msg[role="alert"]'))?.startsWith('Le code n’a pas pu'),
    ).toBe(true)
    await click(button('Renvoyer le code', '.iv-signsheet'))
    expect(requestCode).toHaveBeenCalledTimes(2)
    expect(plain(sheet(' .iv-sign__code'))?.includes('Code envoyé à c•••@exemple.fr.')).toBe(true)
  })

  it('takes the code by e-mail in the same sheet', async () => {
    asApp(true)
    const { requestCode, toDebit } = mandate()
    await click(toDebitButton())
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(requestCode).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="dialog"]:not(.iv-signsheet)')).toBe(null)
    expect(plain(sheet(' .iv-sign__code'))?.includes('Code envoyé à c•••@exemple.fr.')).toBe(true)
    await typeCode('123456')
    expect(toDebit).toHaveBeenCalledWith('123456')
    expect(sheet()).toBe(null)
    expect(document.body.textContent?.includes('Mandat de prélèvement signé')).toBe(true)
  })
})

// INV-48 -------------------------------------------------------------------------------------

const JOURNEY: JourneyTexts = {
  railTitle: 'Votre dossier',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const RECAP: RecapTexts = {
  title: 'Récapitulatif du dossier',
  lead: 'Relisez chaque bloc.',
  blocks: 'Vos informations',
  state: { done: 'À jour', confirm: 'À confirmer', complete: 'À compléter' },
  confirm: 'Confirmer votre dossier',
  privacyTitle: 'Vos données.',
  privacy: '1vest les traite.',
  privacyMore: 'En savoir plus',
  commitTitle: 'Votre engagement.',
  commit: 'Vous nous prévenez.',
  certify: 'Je certifie que ces informations sont exactes',
  certifyHelp: 'Auto-certification.',
  codeNote: 'Vous confirmez ensuite avec un code.',
  ask: 'Confirmer avec un code',
  codeLabel: 'Code reçu par e-mail',
  sent: 'Code envoyé à {{to}}.',
  resend: 'Renvoyer le code',
  send: 'Confirmer mon dossier',
  wrong: { one: 'Un essai', other: '{{n}} essais' },
  attempts: { title: 'Trois codes', body: 'Nouveau code.' },
  expired: { title: 'Expiré', body: 'Dix minutes.' },
  failed: 'Votre confirmation n’a pas été enregistrée.',
}

type FileCard = Parameters<typeof Recap>[0]['cards'][number]
const EARLIER: FileCard = {
  id: 'c-identity',
  title: 'Identité',
  blockIds: ['b-identity'],
  state: 'done',
  confirmedOn: '25/11/2026',
  items: [{ label: 'Nom', value: 'Madame Inès KERVELLA' }],
  step: 'identite',
}
const TO_CONFIRM: FileCard = {
  id: 'c-contact',
  title: 'Coordonnées',
  blockIds: ['b-contact'],
  state: 'confirm',
  items: [{ label: 'Téléphone', value: '+33 6 12 34 56 78' }],
  step: 'coordonnees',
}

function file(
  sign = vi.fn(async (_m: string, _p: string) => ({ ok: true })),
  {
    cards = [EARLIER],
    requestCode = vi.fn(async () => ({ ok: true, to: 'i•••@exemple.fr' })),
    device = true,
  }: {
    cards?: FileCard[]
    requestCode?: () => Promise<{ ok: boolean; to?: string }>
    device?: boolean
  } = {},
) {
  const faceId: FileFaceId = {
    challenge: vi.fn(async () => FILE),
    sign,
    texts: {
      face: { faceid: 'Confirmer avec Face\u00a0ID', android: 'Confirmer avec l’empreinte' },
      code: 'Recevoir un code par e-mail',
      holder: { label: 'Investisseuse', value: 'Madame Inès KERVELLA' },
      blocks: { label: 'Blocs confirmés', value: '{{n}} sur {{total}}, à l’instant' },
      blocksEarlier: '{{n}} sur {{total}}',
      saving: 'Enregistrement de votre confirmation…',
      sending: 'Envoi du code à i•••••@exemple.fr…',
      codeFailed: 'Le code n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.',
      all: { many: 'Vos {{count}} blocs sont confirmés', one: 'Votre bloc est confirmé' },
      numbers: { 2: 'deux' },
      declaration: { label: 'Déclaration', value: 'Ces informations sont exactes.' },
      note: 'Votre confirmation est enregistrée avec sa date et son heure.',
      failed: { faceid: 'Face ID ne vous a pas reconnue.', android: 'Non reconnu.' },
      doneTitle: 'Votre dossier',
      done: {
        faceid: 'Dossier confirmé avec Face ID le {{date}} à {{time}}. Nos équipes le vérifient.',
        android: 'Dossier confirmé.',
      },
      continue: 'Continuer',
    },
  }
  const confirmFile = vi.fn(async (_code: string) => ({ ok: true as const }))
  mount(
    <Recap
      steps={[{ label: 'Récapitulatif', state: 'current' }]}
      cards={cards}
      confirmBlocks={vi.fn(async () => ({ ok: true }))}
      requestCode={requestCode}
      confirmFile={confirmFile}
      base="/dossier"
      done="/?dossier=envoye"
      faceId={device ? faceId : undefined}
      texts={RECAP}
      journey={JOURNEY}
      locale="fr"
    />,
  )
  return { faceId, sign, requestCode, confirmFile }
}
const certify = () => click(document.getElementById('inv-recap-certify') as HTMLInputElement)
const boxFace = () => button('Confirmer avec Face ID', '.iv-sign__face')
const confirmCard = (id: string) =>
  click(
    [...(document.getElementById(id)?.closest('section')?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent?.trim() === 'Confirmer',
    ),
  )
const blocksRow = () => plain(document.querySelectorAll('.iv-signsheet dd')[1])

describe('INV-48 with Face ID (D1 v239 MRecapDossierFaceId)', () => {
  it('keeps the code in a browser, with no banner', () => {
    file()
    expect(boxFace()).toBe(undefined)
    expect(document.body.textContent?.includes(RECAP.codeNote)).toBe(true)
    expect(document.body.textContent?.includes('Votre bloc est confirmé')).toBe(false)
  })

  it('keeps the code in the app when core names no signing device (Face ID off)', () => {
    asApp(true)
    file(undefined, { device: false })
    expect(boxFace()).toBe(undefined)
    expect(document.body.textContent?.includes(RECAP.codeNote)).toBe(true)
  })

  it('asks nothing in the app while a block is left, the box ticked', async () => {
    asApp(true)
    file(undefined, { cards: [EARLIER, TO_CONFIRM] })
    await certify()
    expect(boxFace()?.getAttribute('aria-disabled')).toBe('true')
    expect(
      button('Recevoir un code par e-mail', '.iv-sign__face')?.getAttribute('aria-disabled'),
    ).toBe('true')
  })

  it('confirms the file with the phone’s proof, then « Continuer »', async () => {
    asApp(true)
    const { sign, faceId } = file(undefined, { cards: [EARLIER, TO_CONFIRM] })
    expect(boxFace()?.getAttribute('aria-disabled')).toBe('true')
    await confirmCard('c-contact')
    // Every block confirmed: the banner names them (D1 v239).
    expect(plain(document.querySelector('.iv-banner--success b'))).toBe(
      'Vos deux blocs sont confirmés',
    )
    expect(document.body.textContent?.includes('Identité et coordonnées.')).toBe(true)
    await certify()
    await click(boxFace())
    expect(boxFace()?.getAttribute('aria-expanded')).toBe('true')
    expect(plain(sheet(' h2'))).toBe('Confirmer votre dossier')
    expect([...document.querySelectorAll('.iv-signsheet dd')].map(plain)).toEqual([
      'Madame Inès KERVELLA',
      '2 sur 2',
      'Ces informations sont exactes.',
    ])
    expect(plain(sheet('__note'))).toBe(faceId.texts.note)
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    expect(asked()?.message).toBe(FILE)
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(sign).toHaveBeenCalledWith(FILE, PROOF)
    expect(plain(sheet(' h2'))).toBe('Votre dossier')
    expect(plain(sheet('__msg--ok'))?.endsWith('Nos équipes le vérifient.')).toBe(true)
    // « Continuer », a primary block button, alone (D1 v239).
    const go = button('Continuer', '.iv-signsheet')
    expect(go?.classList.contains('iv-button--primary')).toBe(true)
    expect(sheet('__face')).toBe(null)
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    expect(push).not.toHaveBeenCalled()
    await click(go)
    expect(push).toHaveBeenCalledWith('/?dossier=envoye')
  })

  it('says « à l’instant » only when every block was confirmed on this page', async () => {
    asApp(true)
    file(undefined, { cards: [{ ...TO_CONFIRM }] })
    await confirmCard('c-contact')
    await certify()
    await click(boxFace())
    expect(blocksRow()).toBe('1 sur 1, à l’instant')
  })

  it('leads the bar to the box, whose button opens the sheet', async () => {
    asApp(true)
    file()
    await certify()
    const bar = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => plain(b) === 'Confirmer avec Face ID' && !b.closest('.iv-sign__face'),
    )
    await click(bar)
    expect(push).toHaveBeenCalledWith('#h-conf')
    expect(sheet()).toBe(null)
  })

  it('takes the code by e-mail in the same sheet, saying while it is sent', async () => {
    asApp(true)
    let send: (v: { ok: boolean; to?: string }) => void = () => {}
    const requestCode = vi.fn(() => new Promise<{ ok: boolean; to?: string }>((r) => (send = r)))
    const { confirmFile } = file(undefined, { requestCode })
    await certify()
    await click(boxFace())
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(requestCode).toHaveBeenCalledTimes(1)
    // D1 v254: the address, with the kit's small spinner.
    expect(plain(sheet(' .iv-signsheet__msg[role="status"]'))).toBe(
      'Envoi du code à i•••••@exemple.fr…',
    )
    expect(sheet(' .iv-signsheet__msg .iv-spinner--sm') !== null).toBe(true)
    await act(async () => send({ ok: true, to: 'i•••@exemple.fr' }))
    expect(sheet(' .iv-sign__code') !== null).toBe(true)
    await typeCode('123456')
    await click(button('Confirmer mon dossier', '.iv-signsheet'))
    expect(confirmFile).toHaveBeenCalledWith('123456')
    expect(push).toHaveBeenCalledWith('/?dossier=envoye')
  })

  it('says the confirmation is being recorded with the file’s words', async () => {
    asApp(true)
    let answerCore: (v: { ok: boolean }) => void = () => {}
    const { faceId } = file(vi.fn(() => new Promise<{ ok: boolean }>((r) => (answerCore = r))))
    await certify()
    await click(boxFace())
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(plain(sheet('__status'))).toBe(faceId.texts.saving)
    await act(async () => answerCore({ ok: true }))
    expect(plain(sheet(' h2'))).toBe('Votre dossier')
  })

  it('asks no Face ID while the box’s code is being sent', async () => {
    asApp(true)
    let sent: (v: { ok: boolean; to?: string }) => void = () => {}
    const { sign } = file(undefined, {
      requestCode: () => new Promise((r) => (sent = r)),
    })
    await certify()
    await click(button('Recevoir un code par e-mail', '.iv-sign__face'))
    expect(boxFace()?.getAttribute('aria-disabled')).toBe('true')
    // Even reached another way, the sheet's Face ID asks nothing while the page waits.
    await act(async () => boxFace()?.click())
    const face = button('Confirmer avec Face ID', '.iv-signsheet')
    if (face) await click(face)
    expect(asked()).toBe(undefined)
    expect(sign).not.toHaveBeenCalled()
    await act(async () => sent({ ok: true, to: 'i•••@exemple.fr' }))
  })

  it('offers to send the code again when core could not send it', async () => {
    asApp(true)
    const requestCode = vi
      .fn<() => Promise<{ ok: boolean; to?: string }>>()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, to: 'i•••@exemple.fr' })
    file(undefined, { requestCode })
    await certify()
    await click(boxFace())
    await click(button('Recevoir un code par e-mail', '.iv-signsheet'))
    expect(plain(sheet(' .iv-signsheet__msg[role="alert"]'))).toBe(
      'Le code n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez. Renvoyer le code',
    )
    await click(button(RECAP.resend, '.iv-signsheet'))
    expect(sheet(' .iv-sign__code') !== null).toBe(true)
  })

  it('closes on a refusal of core, the page saying the confirmation failed', async () => {
    asApp(true)
    file(vi.fn(async () => ({ ok: false })))
    await certify()
    await click(boxFace())
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(sheet()).toBe(null)
    expect(document.body.textContent?.includes(RECAP.failed)).toBe(true)
  })

  it('says why core refused the challenge, the act no longer open (#897)', async () => {
    asApp(true)
    const { faceId } = file(vi.fn(async () => ({ ok: true })))
    ;(faceId.challenge as ReturnType<typeof vi.fn>).mockResolvedValueOnce(409)
    await certify()
    await click(boxFace())
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    expect([asked(), sheet()]).toEqual([undefined, null])
    expect(document.body.textContent?.includes('pas possible dans la situation actuelle')).toBe(
      true,
    )
    expect(document.body.textContent?.includes(RECAP.failed)).toBe(false)
  })

  it('closes when core’s challenge or its confirmation throws, as a refusal', async () => {
    asApp(true)
    const { faceId } = file(vi.fn(async () => Promise.reject(new Error('network'))))
    ;(faceId.challenge as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('network'))
    await certify()
    await click(boxFace())
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    expect([asked(), sheet()]).toEqual([undefined, null])
    expect(document.body.textContent?.includes(RECAP.failed)).toBe(true)
    await click(boxFace())
    await click(button('Confirmer avec Face ID', '.iv-signsheet'))
    await answer({ type: 'biometric.result', id: asked()?.id, ok: true, proof: PROOF })
    expect(sheet()).toBe(null)
  })
})

describe('INV-57 « Régler par prélèvement » that cannot open yet (D1 suite v10, #897)', () => {
  it('stays in place, inactive, says why, and asks no code', async () => {
    const requestCode = vi.fn(async () => ({ ok: true as const, to: 'c•••@exemple.fr' }))
    mount(
      <PaymentPanel
        card={{
          title: 'Règlement par virement',
          status: { tone: 'warning', label: 'Attendu' },
          amount: '20 400,00 €',
        }}
        switchTo="direct_debit"
        switchOff="Le prélèvement demande un compte bancaire à votre nom dans votre dossier."
        rib={null}
        ribFailed={false}
        toTransfer={vi.fn(async () => ({ ok: true as const }))}
        requestCode={requestCode}
        toDebit={vi.fn(async (_code: string) => ({ ok: true as const }))}
        texts={PANEL_TEXTS}
        locale="fr"
      />,
    )
    const off = toDebitButton()
    expect(off?.getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(off?.getAttribute('aria-describedby') ?? '')
    expect(plain(why)).toBe(
      'Le prélèvement demande un compte bancaire à votre nom dans votre dossier.',
    )
    await click(off)
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(requestCode).not.toHaveBeenCalled()
  })
})

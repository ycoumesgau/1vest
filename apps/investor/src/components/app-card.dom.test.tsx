// The home's app card is hidden inside the mobile app (PRD 1.13 rule 2, first half; happy-dom).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AppCard, stillHidden } from './app-card'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TEXTS = {
  title: 'Suivez votre dossier sur votre téléphone',
  body: 'Application disponible sur invitation',
  sub: 'Notifications, photo des pièces, signature avec Face ID',
  hidden: 'Carte masquée',
  open: 'Ouvrir l’application',
  close: 'Fermer',
  qr: 'Code QR pour installer l’application sur votre téléphone',
}

let root: Root | undefined
const realUa = navigator.userAgent
const w = window as unknown as { ReactNativeWebView?: { postMessage: (d: string) => void } }

function asApp(on: boolean) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: on ? `${realUa} OnevestDemoApp/0.1.0` : realUa,
  })
  if (on) w.ReactNativeWebView = { postMessage: () => {} }
  else delete w.ReactNativeWebView
}

afterEach(() => {
  localStorage.clear()
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  asApp(false)
})

function render(props: Partial<Parameters<typeof AppCard>[0]> = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<AppCard locale="fr" texts={TEXTS} {...props} />))
  return host
}

const DAY = 86_400_000

describe('the app card', () => {
  it('shows in a browser', () => {
    expect(render().textContent?.includes(TEXTS.title)).toBe(true)
  })

  it('renders nothing inside the app', () => {
    asApp(true)
    expect(render().textContent).toBe('')
  })

  it('stays away for its days, or until the next submission (rule 1)', () => {
    const at = Date.UTC(2026, 11, 1)
    expect(stillHidden(at, at + 6 * DAY, 7)).toBe(true)
    expect(stillHidden(at, at + 7 * DAY, 7)).toBe(false)
    expect(stillHidden(0, at, 7)).toBe(false)
    expect(stillHidden(at, at + DAY, 30, new Date(at + 1000).toISOString())).toBe(false)
    expect(stillHidden(at, at + DAY, 30, new Date(at - 1000).toISOString())).toBe(true)
    expect(stillHidden(at, at + DAY, 30, null)).toBe(true)
  })

  it('links the phone’s button to the invitation page, else opens the code', () => {
    const linked = render({ invite: 'https://example.test/join' })
    const a = linked.querySelector('a.iv-appcard__open')
    expect(a?.getAttribute('href')).toBe('https://example.test/join')
    expect(a?.textContent).toBe('Obtenir l’application')
    act(() => root?.unmount())
    const coded = render()
    expect(coded.querySelector('a.iv-appcard__open')).toBe(null)
    expect(coded.querySelector('button.iv-appcard__open')?.textContent).toBe('Ouvrir l’application')
  })

  it('leads its QR code and phone button to the install address once it exists (#1107)', () => {
    const install = 'https://investisseur.1vest.app/application'
    const card = render({ install, scan: install, invite: 'https://example.test/join' })
    expect(card.querySelector('.iv-appcard__open')?.getAttribute('href')).toBe(install)
    expect(card.querySelector(`[aria-label="${TEXTS.qr}"] svg path`) !== null).toBe(true)
    act(() => root?.unmount())
    const before = render()
    expect(before.querySelector(`[aria-label="${TEXTS.qr}"]`)).toBe(null)
  })

  it('hides as a status with « Annuler », which brings it back; the focus follows', () => {
    const host = render()
    const close = host.querySelector<HTMLButtonElement>('.iv-appcard__close')
    act(() => close?.click())
    const status = host.querySelector('[role="status"]')
    expect(status?.textContent).toBe('Carte masquée Annuler')
    const undo = host.querySelector<HTMLButtonElement>('.iv-proposed__undo')
    expect(document.activeElement === undo).toBe(true)
    expect(Number(localStorage.getItem('iv-investor-appcard-hidden')) > 0).toBe(true)
    act(() => undo?.click())
    expect(host.textContent?.includes(TEXTS.title)).toBe(true)
    expect(localStorage.getItem('iv-investor-appcard-hidden')).toBe(null)
    expect(document.activeElement === host.querySelector('.iv-appcard__close')).toBe(true)
  })

  it('reads a card closed before the latest submission as back, and one closed after as away', () => {
    const now = Date.now()
    localStorage.setItem('iv-investor-appcard-hidden', String(now - DAY))
    expect(render({ sentAt: new Date(now - 2 * DAY).toISOString() }).textContent).toBe(
      'Carte masquée Annuler',
    )
    act(() => root?.unmount())
    expect(
      render({ sentAt: new Date(now - 1000).toISOString() }).textContent?.includes(TEXTS.title),
    ).toBe(true)
    act(() => root?.unmount())
    // A card hidden at load does not take the focus.
    localStorage.setItem('iv-investor-appcard-hidden', String(now - DAY))
    const away = render({ days: 2 })
    expect(document.activeElement === away.querySelector('.iv-proposed__undo')).toBe(false)
    act(() => root?.unmount())
    expect(render({ days: 1 }).textContent?.includes(TEXTS.title)).toBe(true)
  })
})

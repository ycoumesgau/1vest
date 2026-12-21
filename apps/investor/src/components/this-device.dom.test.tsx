// INV-103 « Sur cet appareil » in the app (D1 `MSecuritePreferences`): the switch follows what the
// shell says of the phone and asks it to change; nothing on the web or without biometrics.

import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from '@1vest/portal/native/grammar'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { PushOffNote, ThisDevice } from './this-device'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TEXTS = {
  title: 'Sur cet appareil',
  faceId: { faceid: 'Face ID sur cet iPhone', android: 'Empreinte ou visage sur ce téléphone' },
  help: { faceid: 'Sans Face ID, un code.', android: 'Sans l’empreinte, un code.' },
  none: 'Pas de Face ID ni d’empreinte sur ce téléphone : un code par e-mail.',
  notifications: {
    label: { faceid: 'Notifications sur cet iPhone', android: 'Notifications sur ce téléphone' },
    on: { faceid: 'Arrive sur cet iPhone.', android: 'Arrive sur ce téléphone.' },
    off: { faceid: 'Rien n’arrive.', android: 'Rien n’arrive.' },
    denied: { faceid: 'Refusées dans les réglages.', android: 'Refusées.' },
    settings: { faceid: 'Ouvrir les réglages de l’iPhone', android: 'Ouvrir les réglages' },
  },
}

let root: Root | undefined
const posted: string[] = []
const realUa = navigator.userAgent
const w = window as unknown as { ReactNativeWebView?: { postMessage: (d: string) => void } }

function asApp(on: boolean, android = false) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: on ? `${realUa}${android ? ' Android' : ''} OnevestDemoApp/0.1.0` : realUa,
  })
  if (on) w.ReactNativeWebView = { postMessage: (d) => posted.push(d) }
  else delete w.ReactNativeWebView
}

const phone = {
  type: 'device',
  version: '0.1.0',
  platform: 'ios',
  label: 'iPhone 15',
  faceId: 'on',
  notifications: 'on',
  pushToken: null,
}

const say = (message: object) =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, { detail: JSON.stringify({ tag: BRIDGE_TAG, ...message }) }),
    )
  })

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  posted.length = 0
  document.body.innerHTML = ''
  asApp(false)
})

function render() {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<ThisDevice texts={TEXTS} />))
  return host
}

const sent = () => posted.map((p) => readWebMessage(p))

describe('« Sur cet appareil »', () => {
  it('shows nothing on the web', () => {
    expect(render().textContent).toBe('')
    expect(posted.length).toBe(0)
  })

  it('asks the shell, then shows its Face ID and turns it off through the shell', () => {
    asApp(true)
    const host = render()
    expect(sent()).toEqual([{ type: 'device.ask' }])
    expect(host.textContent).toBe('')
    say(phone)
    const box = host.querySelector<HTMLInputElement>('input[role="switch"]')
    expect(box?.checked).toBe(true)
    expect(host.textContent?.includes('Face ID sur cet iPhone')).toBe(true)
    act(() => box?.click())
    expect(sent().at(-1)).toEqual({ type: 'settings', faceId: false })
    expect(box?.disabled).toBe(true)
    // Refused (Face ID cancelled): the shell says it is still on, the switch stays on.
    say(phone)
    expect(box?.checked).toBe(true)
    expect(box?.disabled).toBe(false)
    say({ ...phone, faceId: 'off' })
    expect(box?.checked).toBe(false)
  })

  it('turns Face ID on through the shell, and ignores what is not the phone', () => {
    asApp(true)
    const host = render()
    say({ ...phone, faceId: 'off' })
    const box = host.querySelector<HTMLInputElement>('input[role="switch"]')
    expect(box?.checked).toBe(false)
    act(() => box?.click())
    expect(sent().at(-1)).toEqual({ type: 'settings', faceId: true })
    // Another answer of the shell, while the change waits: neither its state nor the wait move.
    say({ type: 'scan.cancelled', id: 'r1' })
    expect(box?.checked).toBe(false)
    expect(box?.disabled).toBe(true)
    say(phone)
    expect(box?.checked).toBe(true)
    expect(box?.disabled).toBe(false)
  })

  it('names the fingerprint or the face on Android; on a phone without either, the e-mail code', () => {
    asApp(true, true)
    const host = render()
    say({ ...phone, platform: 'android', faceId: 'off' })
    expect(host.textContent?.includes('Empreinte ou visage sur ce téléphone')).toBe(true)
    say({ ...phone, platform: 'android', faceId: 'unavailable' })
    // D1 v253 `MSecuriteAppareilEtats` (#1265): the note, no switch.
    expect(host.querySelector('h2')?.textContent).toBe('Sur cet appareil')
    expect(host.querySelector('.iv-note')?.textContent).toBe(TEXTS.none)
    // No Face ID switch; the notifications' only.
    expect(host.querySelectorAll('input[role="switch"]').length).toBe(1)
    expect(host.textContent?.includes('Notifications sur ce téléphone')).toBe(true)
  })

  it('draws the notifications on, off and refused, and opens the phone’s settings (D1 v253)', () => {
    asApp(true)
    const host = render()
    say(phone)
    const box = () => host.querySelectorAll<HTMLInputElement>('input[role="switch"]')[1]
    const help = () => document.getElementById(box()?.getAttribute('aria-describedby') ?? '')
    expect([box()?.checked, box()?.disabled, help()?.textContent]).toEqual([
      true,
      false,
      'Arrive sur cet iPhone.',
    ])
    say({ ...phone, notifications: 'off' })
    expect([box()?.checked, help()?.textContent]).toEqual([false, 'Rien n’arrive.'])
    act(() => box()?.click())
    expect(sent().at(-1)).toEqual({ type: 'settings', notifications: true })
    say({ ...phone, notifications: 'denied' })
    expect([box()?.checked, box()?.disabled, help()?.textContent]).toEqual([
      false,
      true,
      'Refusées dans les réglages.',
    ])
    const open = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Ouvrir les réglages de l’iPhone',
    )
    act(() => open?.click())
    expect(sent().at(-1)).toEqual({ type: 'settings.open' })
  })

  it('says atop « Notifications » that this phone receives none, only when it is so', () => {
    asApp(true)
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(<PushOffNote texts={{ faceid: 'Coupées sur cet iPhone.', android: 'x' }} />),
    )
    say(phone)
    expect(host.textContent).toBe('')
    say({ ...phone, notifications: 'denied' })
    expect(host.textContent).toBe('Coupées sur cet iPhone.')
  })
})

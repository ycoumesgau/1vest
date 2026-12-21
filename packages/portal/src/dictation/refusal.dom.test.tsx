// @vitest-environment happy-dom
// D0 v116 (#734) in the mobile app: the portal gives every field the kit's `micRefusal`. A refusal
// names the phone's settings, « Ouvrir les réglages » asks the shell for them, and back in front
// (after that press only) the microphone is read again: allowed, the message goes; nothing starts.
// In a browser, a phone's included, the browser's sentence stays.

import { type DictationEngine, type DictationEvents, DictationProvider, TextArea } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BRIDGE_TAG, SHELL_EVENT } from '../native/grammar'
import { microphoneAllowed, SETTINGS_RETURN_MS, useAppMicRefusal } from './refusal'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
  var ReactNativeWebView: { postMessage(data: string): void } | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const APP = 'Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/0.2.0'
const OLD_APP = 'Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/0.1.0'
const BROWSER = 'Mozilla/5.0 (iPhone) Safari/604.1'

let root: Root | undefined
let host: HTMLDivElement
let userAgent = APP
let posted: string[] = []
let allowed = false
let reads = 0
let on: DictationEvents | undefined
let starts = 0
const engine: DictationEngine = (events) => {
  on = events
  starts += 1
  return () => undefined
}

function Field() {
  const { engine: wrapped, micRefusal } = useAppMicRefusal(engine, async () => {
    reads += 1
    return allowed
  })
  return (
    <DictationProvider engine={wrapped} micRefusal={micRefusal}>
      <TextArea label="Votre réponse" locale="fr" />
    </DictationProvider>
  )
}

beforeEach(() => {
  userAgent = APP
  posted = []
  allowed = false
  reads = 0
  starts = 0
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => userAgent })
  globalThis.ReactNativeWebView = { postMessage: (data) => posted.push(data) }
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  globalThis.ReactNativeWebView = undefined
})

const mount = () => {
  root = createRoot(host)
  act(() => root?.render(<Field />))
}
const refuse = () => {
  act(() => host.querySelector<HTMLButtonElement>('button.iv-dictate')?.click())
  act(() => on?.failed('refused'))
}
const error = () => host.querySelector('p.iv-dictate__error')?.textContent ?? null
const settings = () => host.querySelector<HTMLButtonElement>('p.iv-dictate__fix button')
const status = () => host.querySelector('[role="status"]')?.textContent
const backInFront = () =>
  act(async () => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, {
        detail: JSON.stringify({ tag: BRIDGE_TAG, type: 'app.active' }),
      }),
    )
  })

describe('a field’s dictation refused in the mobile app (D0 v116)', () => {
  it('names the phone, opens its settings, and back in front, allowed, the message goes', async () => {
    mount()
    refuse()
    expect(error()?.includes('réglages du téléphone')).toBe(true)
    // A return to the app before any press reads nothing (a system prompt, a lock).
    await backInFront()
    expect(reads).toBe(0)
    act(() => settings()?.click())
    expect(posted.some((p) => p.includes('settings.open'))).toBe(true)
    // Still refused: the message stays.
    await backInFront()
    expect(reads).toBe(1)
    expect(error()?.includes('réglages du téléphone')).toBe(true)
    act(() => settings()?.click())
    allowed = true
    await backInFront()
    expect(error()).toBe(null)
    expect(status()).toBe('Micro autorisé. Touchez-le pour dicter.')
    expect(starts).toBe(1)
    // Refused again later: the phone's sentence comes back, on the status line too.
    refuse()
    expect(error()?.includes('réglages du téléphone')).toBe(true)
    expect(status()?.includes('réglages du téléphone')).toBe(true)
    expect(settings() === null).toBe(false)
  })

  it('spends one press on one return: the next return asks nothing', async () => {
    mount()
    refuse()
    act(() => settings()?.click())
    await backInFront()
    expect(reads).toBe(1)
    await backInFront()
    expect(reads).toBe(1)
  })

  it('reads nothing on a return long after the press', async () => {
    mount()
    refuse()
    const now = Date.now
    act(() => settings()?.click())
    Date.now = () => now() + SETTINGS_RETURN_MS + 1
    try {
      allowed = true
      await backInFront()
    } finally {
      Date.now = now
    }
    expect(reads).toBe(0)
    expect(error()?.includes('réglages du téléphone')).toBe(true)
  })

  it('keeps the browser’s sentence in a phone’s browser, and in a shell without the microphone', () => {
    for (const agent of [BROWSER, OLD_APP]) {
      userAgent = agent
      mount()
      refuse()
      expect(error()?.includes('navigateur')).toBe(true)
      expect(settings()).toBe(null)
      act(() => root?.unmount())
    }
    root = undefined
  })
})

describe('microphoneAllowed, on return from the settings', () => {
  const nav = (state: string, opens: boolean) => {
    const stopped: string[] = []
    return {
      stopped,
      at: {
        permissions: { query: async () => ({ state }) },
        mediaDevices: {
          getUserMedia: async () => {
            if (!opens) throw new DOMException('no', 'NotAllowedError')
            return { getTracks: () => [{ stop: () => stopped.push('audio') }] }
          },
        },
      } as unknown as Navigator,
    }
  }
  it('asks the microphone, opened and closed at once, whatever the browser’s record says', async () => {
    // The record is not believed (the microphone ADR): WKWebView may keep a stale one.
    expect(await microphoneAllowed(nav('granted', false).at)).toBe(false)
    const probe = nav('denied', true)
    expect(await microphoneAllowed(probe.at)).toBe(true)
    expect(probe.stopped).toEqual(['audio'])
    expect(await microphoneAllowed(nav('prompt', false).at)).toBe(false)
  })
})

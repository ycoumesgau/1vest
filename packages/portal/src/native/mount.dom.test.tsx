// @vitest-environment happy-dom
// The bridge's two mounts: inside the shell each posts its one message, in a browser nothing.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from './grammar'
import { type DeviceMessage, ShellAskPush, ShellSignedIn } from './mount'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
  document.body.innerHTML = ''
  asApp(false)
})

function render(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

describe('the bridge’s mounts', () => {
  it('say « signed in » to the shell, and render nothing', () => {
    asApp(true)
    const host = render(<ShellSignedIn />)
    expect(posted.map((p) => readWebMessage(p))).toEqual([{ type: 'session', signedIn: true }])
    expect(host.innerHTML).toBe('')
  })

  it('tell the shell a dark page, for the band under Android’s buttons (D0 v112)', () => {
    asApp(true)
    document.documentElement.dataset.theme = 'dark'
    render(<ShellSignedIn />)
    delete document.documentElement.dataset.theme
    expect(posted.map((p) => readWebMessage(p))).toEqual([
      { type: 'session', signedIn: true, theme: 'dark' },
    ])
  })

  it('say « signed in » whatever theme the root carries, only dark told (the kit’s contrast)', () => {
    asApp(true)
    document.documentElement.dataset.theme = 'contrast'
    render(<ShellSignedIn />)
    delete document.documentElement.dataset.theme
    expect(posted.map((p) => readWebMessage(p))).toEqual([{ type: 'session', signedIn: true }])
  })

  it('tell the shell the phone’s dark on Auto, the root carrying no theme', () => {
    asApp(true)
    const before = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    render(<ShellSignedIn />)
    window.matchMedia = before
    expect(posted.map((p) => readWebMessage(p))).toEqual([
      { type: 'session', signedIn: true, theme: 'dark' },
    ])
  })

  it('tell the shell a theme changed on the page, the layout still mounted (INV-103)', async () => {
    asApp(true)
    render(<ShellSignedIn />)
    document.documentElement.dataset.theme = 'dark'
    await new Promise((resolve) => setTimeout(resolve, 0))
    delete document.documentElement.dataset.theme
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(posted.map((p) => readWebMessage(p))).toEqual([
      { type: 'session', signedIn: true },
      { type: 'session', signedIn: true, theme: 'dark' },
      { type: 'session', signedIn: true },
    ])
  })

  it('ask the shell for notifications', () => {
    asApp(true)
    render(<ShellAskPush />)
    expect(posted.map((p) => readWebMessage(p))).toEqual([{ type: 'push.ask' }])
  })

  it('post nothing in a browser', () => {
    render(
      <>
        <ShellSignedIn />
        <ShellAskPush />
      </>,
    )
    expect(posted).toEqual([])
  })

  describe('the phone, relayed to the page’s server (#391, #393)', () => {
    const phone: DeviceMessage = {
      type: 'device',
      version: '0.1.0',
      platform: 'ios',
      label: 'iPhone 15',
      faceId: 'on',
      notifications: 'off',
      pushToken: null,
    }
    const KEY = 'k'.repeat(43)
    const say = (message: object) =>
      act(() => {
        window.dispatchEvent(
          new CustomEvent(SHELL_EVENT, { detail: JSON.stringify({ tag: BRIDGE_TAG, ...message }) }),
        )
      })
    const flush = () => act(async () => {})

    it('asks the shell after « signed in », and relays each answer, its secret whole', async () => {
      asApp(true)
      const sent: DeviceMessage[] = []
      render(<ShellSignedIn onDevice={async (d) => (sent.push(d), { ok: true })} />)
      expect(posted.map((p) => readWebMessage(p))).toEqual([
        { type: 'session', signedIn: true },
        { type: 'device.ask' },
      ])
      say(phone)
      say({ ...phone, signingKey: KEY })
      await flush()
      expect(sent).toEqual([phone, { ...phone, signingKey: KEY }])
    })

    it('says « signed in » alone without a relay', () => {
      asApp(true)
      render(<ShellSignedIn />)
      expect(posted.map((p) => readWebMessage(p))).toEqual([{ type: 'session', signedIn: true }])
    })

    it('relays nothing the grammar refuses, nor in a browser', async () => {
      asApp(true)
      const sent: DeviceMessage[] = []
      render(<ShellSignedIn onDevice={async (d) => (sent.push(d), { ok: true })} />)
      say({ ...phone, faceId: 'off', signingKey: KEY })
      say({ type: 'scan.cancelled', id: 'r1' })
      await flush()
      expect(sent).toEqual([])
      act(() => root?.unmount())
      root = undefined
      asApp(false)
      posted.length = 0
      render(<ShellSignedIn onDevice={async (d) => (sent.push(d), { ok: true })} />)
      say(phone)
      await flush()
      expect([sent.length, posted.length]).toEqual([0, 0])
    })
  })
})

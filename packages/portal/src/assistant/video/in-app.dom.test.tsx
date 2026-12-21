// @vitest-environment happy-dom
// The video call in the mobile app (#714, D1 v267 « dans l'application »): the phone refuses the
// microphone to the app, the page says so with « Ouvrir les réglages », and back in front the
// microphone is asked again. In a browser, the same refusal stays the browser's (#712).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_TAG, readWebMessage, SHELL_EVENT } from '../../native/grammar'
import { inMicrophoneShell } from '../../native/web'
import { AssistantProvider, useAssistant } from '../provider'
import { VideoBubble } from './bubble'
import type { CallDeps } from './call'
import { liveDeps } from './livekit'
import { SETTINGS_RETURN_MS, useVideo, VideoProvider } from './provider'
import { VideoPage } from './screens'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
  var ReactNativeWebView: { postMessage(data: string): void } | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/assistante/video',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))

const ID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const APP = 'Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/1.0.0'
const BROWSER = 'Mozilla/5.0 (iPhone) Safari/604.1'

let root: Root | undefined
let host: HTMLDivElement
let userAgent = APP
let refused = true
let permission: 'prompt' | 'denied' | null = 'prompt'
let asked = 0
let opened = 0
let posted: string[] = []

const deps = (): CallDeps => ({
  microphone: async () => {
    asked += 1
    if (refused) throw new DOMException('no', 'NotAllowedError')
    return { mute() {}, unmute() {}, stop() {} }
  },
  // WKWebView may say « prompt » for a microphone the phone refuses: the app decides, not this.
  permission: async () => permission,
  inApp: () => inMicrophoneShell(),
  open: async () => {
    opened += 1
    return {
      status: 201,
      body: { url: 'wss://room.test', token: 't', room: 'r', conversationId: ID, endsAt: null },
    }
  },
  room: () => ({
    connect: async () => {},
    allowSubscribers() {},
    publish: async () => {},
    startAudio: async () => {},
    disconnect: async () => {},
  }),
})

const handles: {
  video?: ReturnType<typeof useVideo>
  assistant?: ReturnType<typeof useAssistant>
} = {}
function Handles() {
  handles.video = useVideo()
  handles.assistant = useAssistant()
  return null
}

beforeEach(() => {
  userAgent = APP
  refused = true
  permission = 'prompt'
  asked = 0
  opened = 0
  posted = []
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => userAgent })
  globalThis.ReactNativeWebView = { postMessage: (data) => posted.push(data) }
  globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith('/conversations')
      ? Response.json({ conversations: [] })
      : Response.json({ id: ID, messages: [] }),
  ) as never
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  globalThis.ReactNativeWebView = undefined
  vi.restoreAllMocks()
})

async function flush() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

async function startRefused(bubble = false) {
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
        <VideoProvider deps={deps} who="Camille Vasseur">
          <Handles />
          {bubble ? <VideoBubble /> : <VideoPage />}
        </VideoProvider>
      </AssistantProvider>,
    ),
  )
  await flush()
  await act(async () => handles.assistant?.video?.())
  await flush()
}

const text = () => host.textContent ?? ''
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)
const backInFront = () =>
  act(async () => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, {
        detail: JSON.stringify({ tag: BRIDGE_TAG, type: 'app.active' }),
      }),
    )
  })

describe('the microphone refused in the mobile app (#714)', () => {
  it('says the phone’s settings, and « Ouvrir les réglages » asks the shell for them', async () => {
    await startRefused()
    expect(handles.video?.snapshot.failure).toBe('mic-app')
    expect(opened).toBe(0)
    expect(text()).toContain('Autorisez le micro pour parler à Claire')
    expect(text()).toContain('Ouvrez les réglages du téléphone, puis 1vest')
    expect(button('J’ai autorisé le micro')).toBeUndefined()
    await act(async () => button('Ouvrir les réglages')?.click())
    expect(posted.map((data) => readWebMessage(data))).toEqual([{ type: 'settings.open' }])
  })

  it('asks the microphone again back from the settings: still refused, the same state; given, the call', async () => {
    await startRefused()
    expect(asked).toBe(1)
    await act(async () => button('Ouvrir les réglages')?.click())
    await backInFront()
    await flush()
    expect(asked).toBe(2)
    expect(handles.video?.snapshot.failure).toBe('mic-app')
    expect(opened).toBe(0)
    refused = false
    await act(async () => button('Ouvrir les réglages')?.click())
    await backInFront()
    await flush()
    expect(asked).toBe(3)
    expect(opened).toBe(1)
    expect(handles.video?.snapshot.phase).toBe('connecting')
  })

  it('asks nothing on a return to the front not from « Ouvrir les réglages », nor twice', async () => {
    await startRefused()
    // A system prompt, a lock, an app switch: the phone is not asked again unasked.
    await backInFront()
    await flush()
    expect(asked).toBe(1)
    await act(async () => button('Ouvrir les réglages')?.click())
    await backInFront()
    await flush()
    expect(asked).toBe(2)
    await backInFront()
    await flush()
    expect(asked).toBe(2)
  })

  it('opens the phone’s settings from the bubble too, then asks again back in front', async () => {
    await startRefused(true)
    expect(handles.video?.snapshot.failure).toBe('mic-app')
    const settings = host.querySelector<HTMLButtonElement>('[aria-label="Ouvrir les réglages"]')
    expect(settings === null).toBe(false)
    // D1 v270: the app's words, « Ouvrir les réglages » and « Continuer par écrit », no other.
    expect(text().includes('Activez-le dans les réglages du téléphone')).toBe(true)
    const buttons = [...host.querySelectorAll('.iv-video__bar [aria-label]')].map((b) =>
      b.getAttribute('aria-label'),
    )
    expect(buttons).toEqual(['Ouvrir les réglages', 'Continuer par écrit'])
    await act(async () => settings?.click())
    expect(posted.map((data) => readWebMessage(data))).toEqual([{ type: 'settings.open' }])
    expect(asked).toBe(1)
    await backInFront()
    await flush()
    expect(asked).toBe(2)
  })

  it('is the phone’s refusal in the app whatever the web view’s permission says', async () => {
    for (const said of ['denied', null] as const) {
      permission = said
      await startRefused()
      expect([said, handles.video?.snapshot.failure]).toEqual([said, 'mic-app'])
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('keeps the browser’s states in an older app, which has no microphone switch', async () => {
    userAgent = 'Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/0.1.0'
    await startRefused()
    expect(handles.video?.snapshot.failure).toBe('mic-refused')
    expect(button('Ouvrir les réglages')).toBeUndefined()
  })

  it('asks nothing on a return long after « Ouvrir les réglages »', async () => {
    await startRefused()
    const now = Date.now()
    await act(async () => button('Ouvrir les réglages')?.click())
    vi.spyOn(Date, 'now').mockReturnValue(now + SETTINGS_RETURN_MS + 1_000)
    await backInFront()
    await flush()
    expect(asked).toBe(1)
  })

  it('stays the browser’s refusal outside the app, and nothing is asked back in front', async () => {
    userAgent = BROWSER
    await startRefused()
    expect(handles.video?.snapshot.failure).toBe('mic-refused')
    expect(button('Ouvrir les réglages')).toBeUndefined()
    await backInFront()
    await flush()
    expect(asked).toBe(1)
  })

  it('is known to the real dependencies from the web view’s user agent', () => {
    expect(liveDeps('/route').inApp?.()).toBe(true)
    userAgent = 'Mozilla/5.0 (iPhone) OnevestDemoApp/0.1.9'
    expect(liveDeps('/route').inApp?.()).toBe(false)
    userAgent = 'Mozilla/5.0 (iPhone) OnevestDemoApp/0.10.0'
    expect(liveDeps('/route').inApp?.()).toBe(true)
    userAgent = APP
    // The marker without the bridge: « Ouvrir les réglages » could post nothing, so not the app.
    globalThis.ReactNativeWebView = undefined
    expect(liveDeps('/route').inApp?.()).toBe(false)
    userAgent = BROWSER
    expect(liveDeps('/route').inApp?.()).toBe(false)
  })
})

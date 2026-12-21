// @vitest-environment happy-dom
// The dictation of a question (#436; D0 v52, D1 `AssistantDictee`, `AssistantDicteeTexte`,
// `AssistantMicroRefuse`): the portal's engine, faked; nothing is sent by the dictation.

import type { DictationEngine, DictationEvents, MicRefusal } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantChat } from './chat'
import { LAST_WORDS_MS, SILENCE_MS } from './dictation'
import { AssistantProvider } from './provider'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const voice = vi.hoisted(() => ({
  engine: undefined as DictationEngine | undefined,
  on: null as DictationEvents | null,
  stops: 0,
  /** What the recognition does when it is stopped. */
  onStop: (() => {}) as (on: DictationEvents) => void,
  /** The portal's `micRefusal` in the mobile app (D0 v116, #734). */
  refusal: undefined as MicRefusal | undefined,
}))
vi.mock('../dictation/provider', () => ({
  usePortalDictation: () => voice.engine,
  usePortalMicRefusal: () => voice.refusal,
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/assistante', useRouter: () => ({}) }))

let root: Root | undefined
let host: HTMLElement
let calls: string[]

beforeEach(() => {
  calls = []
  voice.on = null
  voice.stops = 0
  voice.onStop = () => {}
  voice.refusal = undefined
  voice.engine = (on) => {
    voice.on = on
    return () => {
      voice.stops += 1
      voice.onStop(on)
    }
  }
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}`)
    return Response.json([])
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function mount() {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
        <AssistantChat />
      </AssistantProvider>,
    ),
  )
}

const click = (selector: string) =>
  act(async () => host.querySelector<HTMLButtonElement>(selector)?.click())
const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label)
const press = (label: string) => act(async () => button(label)?.click())
const field = () =>
  host.querySelector<HTMLTextAreaElement | HTMLInputElement>(
    '.iv-chat__composer textarea, .iv-chat__composer input',
  )

describe('the dictation of a question', () => {
  it('writes the words as they come, puts them in the field at « Terminer », and sends nothing', async () => {
    await mount()
    await click('[aria-label="Dicter"]')
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
    await act(async () => voice.on?.words('Quelle est la valeur'))
    await act(async () => voice.on?.words('de mon portefeuille ?'))
    expect(host.querySelector('.iv-chat__composer--dictating')?.textContent).toContain(
      'Quelle est la valeur de mon portefeuille ?',
    )
    // The last phrase comes inside the stop, then the recognition ends.
    voice.onStop = (on) => {
      on.words('Merci.')
      on.end()
    }
    await press('Terminer')
    expect(voice.stops).toBe(1)
    expect(field()?.tagName).toBe('TEXTAREA')
    expect(field()?.value).toBe('Quelle est la valeur de mon portefeuille ? Merci.')
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false)
  })

  it('keeps nothing at « Annuler », and drops the words that come after', async () => {
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.words('Une phrase'))
    const late = voice.on
    await press('Annuler')
    await act(async () => late?.words('trop tard'))
    expect(host.querySelector('.iv-chat__composer--dictating')).toBeNull()
    expect(field()?.value).toBe('')
    expect(field()?.tagName).toBe('INPUT')
  })

  it('waits 3 s at most for the last words after « Terminer »', async () => {
    vi.useFakeTimers()
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.words('Bonjour'))
    const late = voice.on
    await press('Terminer')
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
    await act(async () => vi.advanceTimersByTime(LAST_WORDS_MS))
    await act(async () => late?.words('perdu'))
    expect(field()?.value).toBe('Bonjour')
  })

  it('says a refused microphone over a field still usable', async () => {
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.failed('refused'))
    expect(host.querySelector('.iv-chat__notice')?.getAttribute('role')).toBe('alert')
    expect(field()?.disabled).toBe(false)
  })

  it('names the phone’s settings in the mobile app, the browser’s elsewhere (#714)', async () => {
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.failed('refused'))
    // A membership as a boolean: `expect(undefined).toContain(x)` passes (docs/pitfalls).
    const browser = host.querySelector('.iv-chat__notice')?.textContent ?? ''
    expect(browser.includes('navigateur')).toBe(true)
    act(() => root?.unmount())
    root = undefined
    vi.stubGlobal('ReactNativeWebView', { postMessage() {} })
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: 'Mozilla/5.0 (iPhone) OnevestDemoApp/1.0.0',
    })
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.failed('refused'))
    const phone = host.querySelector('.iv-chat__notice')?.textContent ?? ''
    expect(phone.includes('téléphone')).toBe(true)
    expect(phone.includes('navigateur')).toBe(false)
  })

  it('offers « Ouvrir les réglages » in the app, and the banner goes once allowed (D0 v116)', async () => {
    const onOpenSettings = vi.fn()
    voice.refusal = { place: 'app', canAsk: false, onOpenSettings }
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.failed('refused'))
    await act(async () => button('Ouvrir les réglages')?.click())
    expect(onOpenSettings).toHaveBeenCalledOnce()
    // Back in front, allowed: the portal's prop goes, and with it the banner.
    voice.refusal = undefined
    await act(async () =>
      root?.render(
        <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
          <AssistantChat />
        </AssistantProvider>,
      ),
    )
    expect(host.querySelector('.iv-chat__notice')).toBe(null)
    expect(
      [...host.querySelectorAll('[role="status"]')].some(
        (n) => n.textContent === 'Micro autorisé. Touchez-le pour dicter.',
      ),
    ).toBe(true)
  })

  it('offers no settings for a missing microphone in the app, and says nothing when the prop goes', async () => {
    voice.refusal = { place: 'app', canAsk: false, onOpenSettings: vi.fn() }
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.failed('missing'))
    expect(host.querySelector('.iv-chat__notice') === null).toBe(false)
    expect(button('Ouvrir les réglages')).toBeFalsy()
    voice.refusal = undefined
    await act(async () =>
      root?.render(
        <AssistantProvider audience="investor" locale="fr" name="Camille Vasseur">
          <AssistantChat />
        </AssistantProvider>,
      ),
    )
    expect(
      [...host.querySelectorAll('[role="status"]')].some(
        (n) => n.textContent === 'Micro autorisé. Touchez-le pour dicter.',
      ),
    ).toBe(false)
  })

  it('lets a cancelled dictation’s late end or failure touch nothing of the next one', async () => {
    await mount()
    await click('[aria-label="Dicter"]')
    const first = voice.on
    await press('Annuler')
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.words('La suite'))
    const stops = voice.stops
    await act(async () => first?.end())
    await act(async () => first?.failed('refused'))
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
    expect(host.querySelector('.iv-chat__notice')).toBeNull()
    expect(field()?.value ?? '').toBe('')
    expect(voice.stops).toBe(stops)
  })

  it('lets the 3 s wait of a finished dictation end nothing of the next one', async () => {
    vi.useFakeTimers()
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => voice.on?.words('Bonjour'))
    // The recognition ends at once on « Terminer ».
    voice.onStop = (on) => on.end()
    await press('Terminer')
    voice.onStop = () => {}
    await click('[aria-label="Dicter"]')
    await act(async () => vi.advanceTimersByTime(LAST_WORDS_MS))
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
  })

  it('ends by itself after 10 s of silence, the words to the field, and not while one speaks', async () => {
    vi.useFakeTimers()
    await mount()
    await click('[aria-label="Dicter"]')
    await act(async () => vi.advanceTimersByTime(SILENCE_MS - 1000))
    // A voice heard, no words yet: the silence starts again.
    await act(async () => voice.on?.heard())
    await act(async () => vi.advanceTimersByTime(SILENCE_MS - 1000))
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
    await act(async () => voice.on?.words('Bonjour'))
    await act(async () => vi.advanceTimersByTime(SILENCE_MS - 1000))
    expect(Boolean(host.querySelector('.iv-chat__composer--dictating'))).toBe(true)
    voice.onStop = (on) => on.end()
    await act(async () => vi.advanceTimersByTime(1000))
    expect(host.querySelector('.iv-chat__composer--dictating')).toBeNull()
    expect(field()?.value).toBe('Bonjour')
  })

  it('draws no microphone without an engine', async () => {
    voice.engine = undefined
    await mount()
    expect(host.querySelector('[aria-label="Dicter"]')).toBeNull()
  })
})

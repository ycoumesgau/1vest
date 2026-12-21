// The engine in the kit's own field (D0 v81 to v91): the real TextArea, the microphone faked.
import { type DictationEngine, TextArea, tx } from '@1vest/ui'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Capture, type EngineParts, startDictation } from './engine'
import { VoxtralDictation } from './provider'
import { feed, RATE_48K, sequence, silence, tone } from './testing'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  vi.unstubAllGlobals()
})
const render = (node: React.ReactNode) => {
  root = createRoot(host)
  act(() => root?.render(node))
}
const mic = () => host.querySelector('button.iv-dictate') as HTMLButtonElement
const field = () => host.querySelector('textarea') as HTMLTextAreaElement
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)))

function browserCanDictate() {
  vi.stubGlobal('AudioContext', class {})
  vi.stubGlobal('AudioWorkletNode', class {})
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.reject(new Error('not in this test')) },
  })
}

describe('VoxtralDictation', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices')
  })

  it('gives the fields an engine once in a browser that can dictate, when offered', async () => {
    browserCanDictate()
    render(
      <VoxtralDictation offered longestSeconds={120} url="/api/dictation">
        <TextArea label="Motif" />
      </VoxtralDictation>,
    )
    await settle()
    expect(mic().disabled).toBe(false)
  })

  it('offers the phone settings in the app when the microphone is refused (D0 v116)', async () => {
    browserCanDictate()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => Promise.reject({ name: 'NotAllowedError' }) },
    })
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () => 'Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/0.2.0',
    })
    vi.stubGlobal('ReactNativeWebView', { postMessage: () => undefined })
    try {
      render(
        <VoxtralDictation offered longestSeconds={120} url="/api/dictation">
          <TextArea label="Motif" />
        </VoxtralDictation>,
      )
      await settle()
      act(() => mic().click())
      await settle()
      expect(host.textContent?.includes(tx('ui.dictate.refused.app'))).toBe(true)
      expect(host.querySelector('.iv-dictate__fix button') !== null).toBe(true)
    } finally {
      Reflect.deleteProperty(navigator, 'userAgent')
    }
  })

  it('gives none when core does not offer it, or the browser cannot record', async () => {
    browserCanDictate()
    render(
      <VoxtralDictation offered={false} longestSeconds={120} url="/api/dictation">
        <TextArea label="Motif" />
      </VoxtralDictation>,
    )
    await settle()
    expect(mic().disabled).toBe(true)
    act(() => root?.unmount())
    Reflect.deleteProperty(navigator, 'mediaDevices')
    render(
      <VoxtralDictation offered longestSeconds={120} url="/api/dictation">
        <TextArea label="Motif" />
      </VoxtralDictation>,
    )
    await settle()
    expect(mic().disabled).toBe(true)
    // A browser without the AudioWorklet (an old one) has no working microphone either.
    act(() => root?.unmount())
    browserCanDictate()
    vi.stubGlobal('AudioWorkletNode', undefined)
    render(
      <VoxtralDictation offered longestSeconds={120} url="/api/dictation">
        <TextArea label="Motif" />
      </VoxtralDictation>,
    )
    await settle()
    expect(mic().disabled).toBe(true)
  })
})

/** A field the screen owns, with a text before the dictation. */
function Owned({ engine }: { engine: DictationEngine }) {
  const [text, setText] = useState('Le client')
  return <TextArea label="Motif" value={text} onChange={setText} dictation={engine} />
}

describe('a dictation in the field', () => {
  function rig() {
    let heard: ((s: Float32Array) => void) | null = null
    const answers: ((t: string) => void)[] = []
    const parts: EngineParts = {
      open: (h) => {
        heard = h
        return Promise.resolve<Capture>({ rate: RATE_48K, close: () => undefined })
      },
      send: () => new Promise((resolve) => answers.push(resolve)),
    }
    return {
      engine: (on: Parameters<typeof startDictation>[0]) => startDictation(on, parts, 120),
      speak: (s: Float32Array) => feed((c) => heard?.(c), s),
      answers,
    }
  }
  it('writes each phrase where the caret is, and the last one after the stop', async () => {
    const r = rig()
    render(<Owned engine={r.engine} />)
    act(() => mic().click())
    await settle()
    act(() => r.speak(sequence(tone(0.8), silence(1))))
    await act(async () => r.answers[0]?.('souhaite un rendez-vous'))
    await settle()
    expect(field().value).toBe('Le client souhaite un rendez-vous')
    act(() => r.speak(tone(0.6)))
    act(() => mic().click())
    expect(r.answers).toHaveLength(2)
    await act(async () => r.answers[1]?.('jeudi.'))
    await settle()
    expect(field().value).toBe('Le client souhaite un rendez-vous jeudi.')
    expect(host.querySelector('[role="status"]')?.textContent?.startsWith('Dictée terminée')).toBe(
      true,
    )
  })

  it('says the microphone refused under the field, the text kept', async () => {
    const parts: EngineParts = {
      open: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })),
      send: () => Promise.resolve(''),
    }
    render(<Owned engine={(on) => startDictation(on, parts, 120)} />)
    act(() => mic().click())
    await settle()
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(tx('ui.dictate.refused'))
    expect(field().value).toBe('Le client')
  })

  it('says the connection cut when a phrase fails, the words before it kept', async () => {
    let heard: ((s: Float32Array) => void) | null = null
    let fails = false
    const parts: EngineParts = {
      open: (h) => {
        heard = h
        return Promise.resolve<Capture>({ rate: RATE_48K, close: () => undefined })
      },
      send: () => (fails ? Promise.reject(new Error('502')) : Promise.resolve('bonjour')),
    }
    render(<Owned engine={(on) => startDictation(on, parts, 120)} />)
    act(() => mic().click())
    await settle()
    act(() => feed((c) => heard?.(c), sequence(tone(0.8), silence(1))))
    await settle()
    fails = true
    act(() => feed((c) => heard?.(c), sequence(tone(0.8), silence(1))))
    await settle()
    expect(field().value).toBe('Le client bonjour')
    expect(host.querySelector('.iv-dictate__error')?.textContent).toBe(tx('ui.dictate.cut'))
  })
})

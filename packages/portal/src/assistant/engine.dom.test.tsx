// @vitest-environment happy-dom
// The assistant's composer gets the same Voxtral engine as the portal's TextAreas (#436): the
// provider gives it, once offered in a browser that can dictate; none otherwise.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePortalDictation, VoxtralDictation } from '../dictation/provider'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let seen: unknown = 'unset'
function Probe() {
  seen = usePortalDictation()
  return null
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  seen = 'unset'
  Reflect.deleteProperty(navigator, 'mediaDevices')
  vi.unstubAllGlobals()
})

async function mount(offered: boolean) {
  vi.stubGlobal('AudioContext', class {})
  vi.stubGlobal('AudioWorkletNode', class {})
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.reject(new Error('not in this test')) },
  })
  root = createRoot(document.createElement('div'))
  await act(async () =>
    root?.render(
      <VoxtralDictation offered={offered} longestSeconds={120} url="/api/dictation">
        <Probe />
      </VoxtralDictation>,
    ),
  )
}

describe('the engine of the assistant’s composer', () => {
  it('is the portal’s, once offered', async () => {
    await mount(true)
    expect(typeof seen).toBe('function')
  })

  it('is none when core does not offer it', async () => {
    await mount(false)
    expect(seen).toBeUndefined()
  })
})

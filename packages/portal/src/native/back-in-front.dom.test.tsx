// @vitest-environment happy-dom
// Back from the phone's settings (#714): the shell says `app.active`, and the page reads the
// microphone again.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_TAG, SHELL_EVENT } from './grammar'
import { useBackInFront } from './use-shell'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function Page({ back }: { back: () => void }) {
  useBackInFront(back)
  return null
}

const shellSays = (message: object) =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent(SHELL_EVENT, { detail: JSON.stringify({ tag: BRIDGE_TAG, ...message }) }),
    )
  })

describe('back in front, from the shell', () => {
  it('calls the page on `app.active` only, and no more once unmounted', () => {
    const back = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<Page back={back} />))
    shellSays({ type: 'app.active' })
    shellSays({ type: 'scan.cancelled', id: 's1' })
    expect(back).toHaveBeenCalledTimes(1)
    act(() => root?.unmount())
    root = undefined
    shellSays({ type: 'app.active' })
    expect(back).toHaveBeenCalledTimes(1)
  })
})

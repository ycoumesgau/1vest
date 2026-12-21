// @vitest-environment happy-dom
// « Mes clients | Tout le cabinet »: on PAR-27 the switch drops « Conseiller référent », which
// would otherwise keep the scope it says (the form sends it with every filter).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/agenda',
}))

const { ScopeSwitch } = await import('./scope')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockReset()
})

function mount(clear?: string[]) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <ScopeSwitch
        value="mine"
        label="Périmètre"
        mine="Mes clients"
        firm="Tout le cabinet"
        clear={clear}
      />,
    ),
  )
  const firm = [...document.querySelectorAll('[role="radio"]')].find(
    (b) => b.textContent === 'Tout le cabinet',
  ) as HTMLElement
  act(() => firm.click())
  return String(push.mock.calls.at(-1)?.[0])
}

describe('ScopeSwitch', () => {
  it('drops the settings it overrides, keeps the others', () => {
    window.history.replaceState(
      null,
      '',
      '/agenda?conseiller=u-me&client=h-1&perimetre=mes-clients',
    )
    expect(mount(['conseiller'])).toBe('/agenda?client=h-1&perimetre=cabinet')
  })

  it('keeps the whole address by default (PAR-10, PAR-30)', () => {
    window.history.replaceState(null, '', '/?conseiller=u-me')
    expect(mount()).toBe('/agenda?conseiller=u-me&perimetre=cabinet')
  })
})

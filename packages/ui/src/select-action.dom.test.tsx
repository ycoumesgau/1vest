// @vitest-environment happy-dom
// D2 v211 PAR-31-revue 1: the kit's Select with an option that acts (« Créer un nouveau
// client »), last, under a rule, its icon before it; a real option the keys reach.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Select } from './app/inputs'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

function render(node: ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

describe('Select, an option that acts (D2 v211)', () => {
  it('draws it as an action with its icon, and gives its value to onChange', () => {
    const onChange = vi.fn((event: { target: { value: string } }) => event.target.value)
    render(
      <Select
        label="Client"
        placeholder="Choisir un client"
        value=""
        onChange={onChange}
        options={[
          { value: 'a', label: 'Camille Vasseur' },
          {
            value: 'new',
            label: 'Créer un nouveau client',
            reason: 'Le client est ajouté, puis vous revenez ici',
            action: 'add',
          },
        ]}
        locale="fr"
      />,
    )
    const box = host.querySelector<HTMLElement>('[role="combobox"]')
    act(() => box?.click())
    const options = host.querySelectorAll('[role="option"]')
    const last = options[options.length - 1]
    expect(last?.classList.contains('iv-combo__option--action')).toBe(true)
    expect(options[0]?.classList.contains('iv-combo__option--action')).toBe(false)
    expect(last?.querySelector('.iv-combo__text .iv-i') !== null).toBe(true)
    expect(last?.textContent).toContain('Le client est ajouté, puis vous revenez ici')
    act(() => (last as HTMLElement).click())
    expect(onChange).toHaveReturnedWith('new')
  })
})

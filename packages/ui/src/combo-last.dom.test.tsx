// @vitest-environment happy-dom
// D2 v211 PAR-31-revue: above 15 clients the client field is a Combobox whose last option acts
// (« Créer un nouveau client »): last whatever is typed, reached by the keys, and under
// « Aucun client ne correspond. » when no client is found.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Combobox } from './app/combobox'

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

const entries = ['Camille Vasseur', 'Agnès Roux', 'Zoé Martin'].map((label, i) => ({
  value: `c${i}`,
  label,
}))

function render(onChoose: () => void, onChange = vi.fn()) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <Combobox
        id="c"
        label="Client"
        entries={entries}
        value={null}
        onChange={onChange}
        last={{
          label: 'Créer un nouveau client',
          meta: 'Le client est ajouté, puis vous revenez ici',
          icon: 'add',
          none: 'Aucun client ne correspond.',
          onChoose,
        }}
        locale="fr"
      />,
    ),
  )
}
const field = () => document.getElementById('c') as HTMLInputElement
const options = () => [...document.querySelectorAll('[role="option"]')]
function type(text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function key(name: string) {
  act(() => {
    field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
  })
}

describe('Combobox, an option that acts last (D2 v211)', () => {
  it('stays last after the sorted entries, and Enter on it acts without a value', () => {
    const onChoose = vi.fn()
    const onChange = vi.fn()
    render(onChoose, onChange)
    key('ArrowDown')
    const labels = options().map((o) => o.textContent)
    expect(labels).toEqual([
      'Agnès Roux',
      'Camille Vasseur',
      'Zoé Martin',
      'Créer un nouveau clientLe client est ajouté, puis vous revenez ici',
    ])
    expect(options()[3]?.classList.contains('iv-combo__option--action')).toBe(true)
    for (let i = 0; i < 4; i++) key('ArrowDown')
    expect(field().getAttribute('aria-activedescendant')).toBe(options()[3]?.id)
    key('Enter')
    expect(onChoose).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(field().getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps it under what is typed, and says no client was found above it', () => {
    const onChoose = vi.fn()
    render(onChoose)
    type('cam')
    expect(options().map((o) => o.textContent?.slice(0, 15))).toEqual([
      'Camille Vasseur',
      'Créer un nouvea',
    ])
    expect(document.querySelector('.iv-combo__none')).toBe(null)
    type('xyz')
    expect(options().length).toBe(1)
    expect(document.querySelector('.iv-combo__none')?.textContent).toBe(
      'Aucun client ne correspond.',
    )
    // The kit's own « Aucun résultat » is not said beside it.
    expect(document.querySelector<HTMLElement>('.iv-combo__empty')?.hidden).toBe(true)
    act(() => {
      options()[0]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(onChoose).toHaveBeenCalledTimes(1)
  })
})

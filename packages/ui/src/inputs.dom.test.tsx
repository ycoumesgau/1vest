// Focus moves of the form components in a DOM (happy-dom): what takes the focus when a part opens.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { RadioCard, RadioCards } from './app/inputs'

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

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

describe('RadioCards', () => {
  const group = (other: boolean) => (
    <RadioCards
      legend="Quelle entité souscrit ?"
      more={other && <input id="search" aria-label="Nom ou numéro SIREN" />}
    >
      <RadioCard name="e" label="Quercine Vie" checked={!other} onChange={() => undefined} />
      <RadioCard name="e" label="Une autre société" checked={other} onChange={() => undefined} />
    </RadioCards>
  )

  it('the search takes the focus when « Une autre société » opens it, and leaves with a known entity', () => {
    mount(group(false))
    expect(document.getElementById('search')).toBe(null)
    act(() => root?.render(group(true)))
    expect(document.activeElement?.id).toBe('search')
    act(() => root?.render(group(false)))
    expect(document.getElementById('search')).toBe(null)
  })

  it('a group mounted with the search open leaves the focus where it was, and keeps it there', () => {
    mount(group(true))
    expect(document.activeElement?.id === 'search').toBe(false)
    const other = document.querySelectorAll('input[type="radio"]')[1] as HTMLElement
    other.focus()
    act(() => root?.render(group(true)))
    expect(document.activeElement).toBe(other)
  })
})

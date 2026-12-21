// ColorField in a DOM (happy-dom): the format error waits for the field to be left, and the two
// buttons of the proposal give the colour or empty the field.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ColorField } from './business/brand'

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

function Owned({ start, onReset }: { start: string; onReset?: () => void }) {
  const [value, setValue] = useState(start)
  return (
    <ColorField
      id="c"
      value={value}
      onChange={setValue}
      onUseProposed={setValue}
      onReset={() => {
        onReset?.()
        setValue('')
      }}
    />
  )
}

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const input = () => document.getElementById('c') as HTMLInputElement
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement

describe('ColorField', () => {
  it('a value that is not a colour is said once the field is left, and tied to it', () => {
    mount(<Owned start="#7A3E" />)
    expect(document.querySelector('.iv-field__error')).toBe(null)
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    const error = document.querySelector('.iv-field__error')
    expect(error?.textContent).toBe('Saisissez une couleur au format #RRGGBB, par exemple #7A3E12.')
    expect(input().getAttribute('aria-describedby')).toBe('c-e')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    // Typing again takes the error away until the field is left again.
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      set?.call(input(), '#7A3E1')
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(input().value).toBe('#7A3E1')
    expect(document.querySelector('.iv-field__error')).toBe(null)
  })

  it('« Utiliser la couleur proposée » puts it in the field; « Revenir… » empties it', () => {
    const onReset = vi.fn()
    mount(<Owned start="#3B82F6" onReset={onReset} />)
    act(() => button('Utiliser la couleur proposée').click())
    expect(input().value).toBe('#448bff')
    expect(document.querySelector('.iv-colorfield__fix')).toBe(null)
    mount(<Owned start="#3B82F6" onReset={onReset} />)
    act(() => button('Revenir à la couleur par défaut').click())
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(input().value).toBe('')
  })
})

// @vitest-environment happy-dom
// BO-63's « Enregistrer » (D3 v145): shut while the line is as it was opened.
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { SaveWhenChanged } from './save'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      h('div', null, [
        h('form', { id: 'f', key: 'f' }, h('input', { name: 'name', defaultValue: 'Tanizor' })),
        h(SaveWhenChanged, { key: 'b', form: 'f', label: 'Enregistrer' }),
      ]),
    ),
  )
  const input = document.querySelector('input') as HTMLInputElement
  const button = document.querySelector('button') as HTMLButtonElement
  const type = (value: string) =>
    act(() => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const form = document.querySelector('form') as HTMLFormElement
  return { button, type, form }
}

describe('SaveWhenChanged', () => {
  it('is shut until a field differs, and shut again once it is put back', () => {
    const { button, type } = mount()
    expect(button.getAttribute('aria-disabled')).toBe('true')
    type('Tanizor SAS')
    expect(button.hasAttribute('aria-disabled')).toBe(false)
    type('Tanizor')
    expect(button.getAttribute('aria-disabled')).toBe('true')
  })
  it('sends nothing while shut', () => {
    const { button } = mount()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      button.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
  })
  it('sends once: after the form left, a second press sends nothing', () => {
    const { button, type, form } = mount()
    type('Tanizor SAS')
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(button.getAttribute('aria-busy')).toBe('true')
    const again = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      button.dispatchEvent(again)
    })
    expect(again.defaultPrevented).toBe(true)
  })
})

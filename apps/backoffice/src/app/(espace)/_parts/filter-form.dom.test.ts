// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))

const { FilterForm } = await import('./client')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

/** Types into a field as a person does: the value, then the `input` event React listens to. */
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('FilterForm sends a typed field once left, a choice at once (BO-92)', () => {
  it('does not send at each key, sends on leaving a changed name, and on a choice', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h(
          FilterForm,
          null,
          h('input', { type: 'search', name: 'destinataire', defaultValue: '' }),
          h(
            'select',
            { name: 'etat', defaultValue: '' },
            h('option', { value: '' }),
            h('option', { value: 'envoye' }),
          ),
        ),
      ),
    )
    const form = host.querySelector('form') as HTMLFormElement
    const sent = vi.fn()
    form.requestSubmit = sent
    const name = host.querySelector('input') as HTMLInputElement
    act(() => type(name, 'Vass'))
    const afterTyping = sent.mock.calls.length
    act(() => {
      name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    const afterLeaving = sent.mock.calls.length
    const select = host.querySelector('select') as HTMLSelectElement
    act(() => {
      select.value = 'envoye'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect([afterTyping, afterLeaving, sent.mock.calls.length]).toEqual([0, 1, 2])
  })

  it('does not send on leaving a name left as it was', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        h(
          FilterForm,
          null,
          h('input', { type: 'search', name: 'destinataire', defaultValue: 'Vasseur' }),
        ),
      ),
    )
    const form = host.querySelector('form') as HTMLFormElement
    const sent = vi.fn()
    form.requestSubmit = sent
    const name = host.querySelector('input') as HTMLInputElement
    act(() => {
      name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(sent.mock.calls.length).toBe(0)
  })
})

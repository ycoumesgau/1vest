// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { AddWhenFilled } from './add-when-filled'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const add = () => document.querySelector('button') as HTMLButtonElement
const form = () => document.querySelector('form') as HTMLFormElement
const set = async (name: string, value: string, kind: 'input' | 'change' = 'input') => {
  const el = form().elements.namedItem(name) as HTMLInputElement
  await act(async () => {
    el.value = value
    el.dispatchEvent(new Event(kind, { bubbles: true }))
  })
}

const mount = async () => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      h(
        'form',
        { id: 'bo62-ajout' },
        h('input', { name: 'shareClassId', defaultValue: 'c1' }),
        h('input', { name: 'date', defaultValue: '' }),
        h('input', { name: 'value', defaultValue: '' }),
        h('textarea', { name: 'source', defaultValue: '' }),
        h('input', { type: 'hidden', name: 'sourceDocumentId', defaultValue: '' }),
        h(AddWhenFilled, { label: 'Enregistrer la valeur' }),
      ),
    )
  })
  let sent = 0
  form().addEventListener('submit', (e) => {
    e.preventDefault()
    sent += 1
  })
  return () => sent
}

describe('BO-62 « Enregistrer la valeur » waits for the part, the date, the value and a source (D3 v145 BO-62-vl l.89-90)', () => {
  it('stays held with a document joined while the date and the value are empty', async () => {
    const sent = await mount()
    expect(add().getAttribute('aria-disabled')).toBe('true')
    // The document filed: its hidden field set and said by a change, as NavAttach does.
    await set('sourceDocumentId', '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10', 'change')
    expect(add().getAttribute('aria-disabled')).toBe('true')
    await act(async () => add().click())
    expect(sent()).toBe(0)
    await set('date', '28/11/2026')
    expect(add().getAttribute('aria-disabled')).toBe('true')
    await set('value', '158,51')
    expect(add().getAttribute('aria-disabled')).toBe(null)
  })

  it('takes a typed source in place of a document, and holds again once the source is cleared', async () => {
    await mount()
    await set('value', '158,51')
    await set('source', 'Publication du 28/11')
    // The date still empty: held.
    expect(add().getAttribute('aria-disabled')).toBe('true')
    await set('date', '28/11/2026')
    expect(add().getAttribute('aria-disabled')).toBe(null)
    await set('source', '   ')
    expect(add().getAttribute('aria-disabled')).toBe('true')
    await set('source', 'Publication du 28/11')
    await set('shareClassId', '', 'change')
    expect(add().getAttribute('aria-disabled')).toBe('true')
  })
})

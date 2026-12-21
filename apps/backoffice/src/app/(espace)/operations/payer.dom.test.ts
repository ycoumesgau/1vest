// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AcceptPayer } from './payer'

// BO-80 « Accepter le payeur » (D3 v205 `BO-80-payeur`, `BO-80-payeur-etats` 1 and 2): inactive
// with its reason until the reason is written and a document chosen, and with no document to
// choose, inactive with the way to ask for one.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WHY = {
  both: 'Écrivez le motif et choisissez la pièce.',
  reason: 'Écrivez le motif.',
  evidence: 'Choisissez la pièce.',
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(none: string | null) {
  act(() =>
    root.render(
      h(
        'div',
        null,
        h(
          'form',
          { id: 'f' },
          h('textarea', { name: 'reason', defaultValue: '' }),
          h('input', { type: 'radio', name: 'documentId', value: 'd1' }),
        ),
        h(AcceptPayer, { form: 'f', label: 'Accepter le payeur', why: { ...WHY, none } }),
      ),
    ),
  )
}
const button = () => host.querySelector('button') as HTMLButtonElement
const said = () => {
  const id = button().getAttribute('aria-describedby')
  return id ? (document.getElementById(id)?.textContent ?? '') : null
}
const fire = (el: Element, type: string) => el.dispatchEvent(new Event(type, { bubbles: true }))

describe('« Accepter le payeur »', () => {
  it('opens once the reason is written and a document chosen, and says what is missing before', () => {
    render(null)
    expect(button().getAttribute('aria-disabled')).toBe('true')
    expect(said()).toBe(WHY.both)
    const reason = host.querySelector('textarea') as HTMLTextAreaElement
    act(() => {
      reason.value = 'Société du porteur'
      fire(reason, 'input')
    })
    expect(said()).toBe(WHY.evidence)
    const radio = host.querySelector('input[type=radio]') as HTMLInputElement
    act(() => {
      radio.checked = true
      fire(radio, 'change')
    })
    expect(button().hasAttribute('aria-disabled')).toBe(false)
    expect(said()).toBe(null)
  })

  it('stays inactive with the way to ask when the file holds no document', () => {
    render('Demandez-la au client.')
    const reason = host.querySelector('textarea') as HTMLTextAreaElement
    act(() => {
      reason.value = 'Motif'
      fire(reason, 'input')
    })
    expect(button().getAttribute('aria-disabled')).toBe('true')
    expect(said()).toBe('Demandez-la au client.')
    // An inactive button submits nothing.
    const submitted = new Event('click', { bubbles: true, cancelable: true })
    button().dispatchEvent(submitted)
    expect(submitted.defaultPrevented).toBe(true)
  })
})

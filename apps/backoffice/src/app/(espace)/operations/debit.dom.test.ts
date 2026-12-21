// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DebitAnswers } from './debit'

// « Simuler un prélèvement » (D3 v205 `BO-80-prelevement-etats` 2, 3): the answers of the debit
// chosen, one that does not apply inactive with its reason, the first that applies chosen.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const choices = {
  planned: [
    { answer: 'debit_collected' as const, off: false, label: 'Prélevé', note: 'À sa date' },
    { answer: 'debit_cleared' as const, off: true, label: 'Délai écoulé', note: 'Pas encore' },
    { answer: 'debit_rejected' as const, off: false, label: 'Rejeté', note: 'Impayé' },
  ],
  collected: [
    { answer: 'debit_collected' as const, off: true, label: 'Prélevé', note: 'Déjà encaissé' },
    { answer: 'debit_cleared' as const, off: false, label: 'Délai écoulé', note: 'Rapproché' },
    { answer: 'debit_rejected' as const, off: false, label: 'Rejeté', note: 'Impayé' },
  ],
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

describe('the bank’s answers for the debit chosen', () => {
  it('greys what does not apply, chooses the first that does, and follows the list', () => {
    act(() =>
      root.render(
        h(
          'form',
          { id: 'f' },
          h(
            'select',
            { name: 'subscription', defaultValue: 'planned' },
            h('option', { value: 'planned' }),
            h('option', { value: 'collected' }),
          ),
          h(DebitAnswers, { form: 'f', legend: 'Réponse', choices, first: 'planned' }),
        ),
      ),
    )
    const radios = () => [...host.querySelectorAll<HTMLInputElement>('input[type=radio]')]
    expect(radios().map((r) => r.disabled)).toEqual([false, true, false])
    expect(radios().find((r) => r.checked)?.value).toBe('debit_collected')
    const select = host.querySelector('select') as HTMLSelectElement
    act(() => {
      select.value = 'collected'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(radios().map((r) => r.disabled)).toEqual([true, false, false])
    expect(radios().find((r) => r.checked)?.value).toBe('debit_cleared')
    expect(host.textContent).toContain('Déjà encaissé')
  })
})

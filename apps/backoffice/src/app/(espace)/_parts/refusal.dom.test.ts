// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const { PieceRefusal } = await import('./refusal')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const reasons = [
  { value: 'not_the_person', label: 'Personne', shared: 'Pas la personne', message: 'Autre nom.' },
  { value: 'other', label: 'Autre', shared: 'Autre', message: '' },
]

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('« Refuser la pièce » (D3 v123, #689)', () => {
  it('names the picked reason by core’s code beside the words the sender reads', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        h(PieceRefusal, {
          close: '/x',
          title: 'Refuser',
          sub: '',
          submit: 'Refuser',
          legend: 'Motif',
          messageLabel: 'Message',
          help: '',
          compose: '{{reason}} : {{message}}',
          reasons,
          requirement: 'r1',
          back: '/x',
          action: async () => {},
          locale: 'fr',
        }),
      )
    })
    const field = (name: string) =>
      document.querySelector<HTMLInputElement>(`input[type=hidden][name="${name}"]`)?.value
    expect(field('code')).toBe('')
    // The kit's radios carry no value: the first is « Personne », the panel's `not_the_person`.
    const radio = document.querySelectorAll<HTMLInputElement>('input[type=radio]')[0]
    await act(async () => radio?.click())
    expect(field('code')).toBe('wrong_person')
    expect(field('reason')).toBe('Pas la personne : Autre nom.')
  })
})

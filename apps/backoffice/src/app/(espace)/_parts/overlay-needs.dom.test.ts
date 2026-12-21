// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams('ajouter=1'),
}))

const { UrlPanel } = await import('./overlay')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const create = () =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Créer la part en brouillon',
  ) as HTMLButtonElement

describe('UrlPanel holds its action while a needed field is empty (D3 v145 BO-61-part)', () => {
  it('holds « Créer la part » until the KID and the name are there, a script’s field included', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      const form = h(
        'form',
        { id: 'bo61-ajout' },
        h('input', { type: 'hidden', name: 'kidDocumentId', defaultValue: '' }),
        h('input', { name: 'code', defaultValue: '' }),
      )
      const props = {
        close: '/',
        title: 'Ajouter une part',
        form: 'bo61-ajout',
        submit: 'Créer la part en brouillon',
        needs: ['kidDocumentId', 'code'],
        locale: 'fr',
      } as unknown as Parameters<typeof UrlPanel>[0]
      root?.render(h(UrlPanel, props, form))
    })
    await act(async () => {})
    expect(create().getAttribute('aria-disabled')).toBe('true')
    let sent = 0
    const form = document.getElementById('bo61-ajout') as HTMLFormElement
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      sent += 1
    })
    await act(async () => create().click())
    expect(sent).toBe(0)
    const code = form.elements.namedItem('code') as HTMLInputElement
    await act(async () => {
      code.value = 'F'
      code.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(create().getAttribute('aria-disabled')).toBe('true')
    // The KID filed: the drop sets the hidden field and says so by a change.
    const kid = form.elements.namedItem('kidDocumentId') as HTMLInputElement
    await act(async () => {
      kid.value = '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10'
      kid.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(create().getAttribute('aria-disabled')).toBe(null)
  })
})

describe('UrlPanel holds its action on a limit reached (D3 v187 `BO-44-direct-etats` state 1)', () => {
  it('holds « Lancer le criblage » with nothing missing, and sends nothing', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const render = (hold: boolean) =>
      root?.render(
        h(
          UrlPanel,
          {
            close: '/',
            title: 'Relancer un criblage',
            form: 'bo44-relancer',
            submit: 'Lancer le criblage',
            hold,
            locale: 'fr',
          } as unknown as Parameters<typeof UrlPanel>[0],
          h('form', { id: 'bo44-relancer' }),
        ),
      )
    await act(async () => render(true))
    const launch = () =>
      [...document.querySelectorAll('button')].find(
        (b) => b.textContent === 'Lancer le criblage',
      ) as HTMLButtonElement
    expect(launch().getAttribute('aria-disabled')).toBe('true')
    let sent = 0
    document.getElementById('bo44-relancer')?.addEventListener('submit', (e) => {
      e.preventDefault()
      sent += 1
    })
    await act(async () => launch().click())
    expect(sent).toBe(0)
    await act(async () => render(false))
    expect(launch().getAttribute('aria-disabled')).toBe(null)
  })
})

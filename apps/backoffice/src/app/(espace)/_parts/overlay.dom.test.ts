// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams('clore=1'),
}))

const { UrlDialog } = await import('./overlay')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const submitButton = () =>
  [...document.querySelectorAll('button[type="submit"]')].find(
    (b) => b.getAttribute('form') === 'clore',
  ) as HTMLButtonElement

describe('UrlDialog holds its submit while a required field is empty (D3 v98 BO-25-relation-clore)', () => {
  it('holds it at first, then lets it go once a reason is chosen', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      const form = h(
        'form',
        { id: 'clore' },
        h(
          'select',
          { name: 'reason', defaultValue: '' },
          h('option', { value: '' }, '…'),
          h('option', { value: 'duplicate' }, 'Doublon'),
        ),
      )
      // The dialog's props call for children: they come as createElement's third argument.
      const props = {
        close: '/',
        title: 'Clore sans suite',
        form: 'clore',
        submit: 'Clore sans suite',
        cancel: 'Garder la demande',
        needs: { name: 'reason', missing: 'Choisissez un motif.' },
        locale: 'fr',
      } as unknown as Parameters<typeof UrlDialog>[0]
      root?.render(h(UrlDialog, props, form))
    })
    await act(async () => {})
    expect(submitButton().getAttribute('aria-disabled')).toBe('true')
    expect(document.body.textContent?.includes('Choisissez un motif.')).toBe(true)
    // Held, a click sends nothing: the form's submit never fires.
    let sent = 0
    document.getElementById('clore')?.addEventListener('submit', (e) => {
      e.preventDefault()
      sent += 1
    })
    const held = new MouseEvent('click', { bubbles: true, cancelable: true })
    await act(async () => {
      submitButton().dispatchEvent(held)
    })
    expect(held.defaultPrevented).toBe(true)
    expect(sent).toBe(0)
    const select = document.querySelector('select[name="reason"]') as HTMLSelectElement
    await act(async () => {
      select.value = 'duplicate'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(submitButton().getAttribute('aria-disabled')).toBe(null)
    expect(document.body.textContent?.includes('Choisissez un motif.')).toBe(false)
  })
})

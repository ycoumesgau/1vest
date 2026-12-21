// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))

const { ApproveButton, InvoiceChecks } = await import('./client')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const words = {
  ok: ['{{n}} conforme', '{{n}} conformes'] as [string, string],
  look: ['{{n}} à regarder', '{{n}} à regarder'] as [string, string],
  block: ['{{n}} bloquant', '{{n}} bloquants'] as [string, string],
  lookText: 'À regarder avant d’approuver.',
  lookAction: 'Regarder',
  lookSeen: 'Regardée.',
}

async function render(
  statement: string,
  approve: { off: boolean; lookFirst: boolean },
  viewer = 'u-sarah',
) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      h(
        'div',
        null,
        h(ApproveButton, {
          statement,
          viewer,
          action: async () => {},
          label: 'Approuver',
          what: ' le relevé',
          off: approve.off,
          why: 'Deux contrôles sont bloquants.',
          lookFirst: approve.lookFirst,
          lookWhy: '« Approuver » s’active une fois la facture regardée.',
        }),
        h(InvoiceChecks, {
          statement,
          viewer,
          label: 'Ce que 1vest vérifie',
          rows: [
            { n: 1, label: 'Montant', source: 'Lu : 3 263,14 €.', result: 'ok' },
            { n: 3, label: 'Émise par le cabinet', source: 'Destinataire non lu.', result: 'look' },
          ],
          invoiceHref: '/piece/d-1',
          words,
          locale: 'fr',
        }),
      ),
    )
  })
  const button = document.querySelector('button[type="submit"]') as HTMLButtonElement
  const look = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Regarder')
  return { button, look }
}

describe('« Approuver » and the invoice to look at (D3 v144 `-etats-suite` 5)', () => {
  it('stays off with its reason until « Regarder » opens the invoice', async () => {
    const { button, look } = await render('s-look', { off: false, lookFirst: true })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(
      document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('« Approuver » s’active une fois la facture regardée.')
    // The click is not sent while it is off.
    const submitted = new Event('submit', { bubbles: true, cancelable: true })
    button.form?.dispatchEvent(submitted)
    expect(submitted.defaultPrevented).toBe(true)
    await act(async () => {
      look?.addEventListener('click', (event) => event.preventDefault())
      look?.click()
    })
    expect(button.hasAttribute('aria-disabled')).toBe(false)
    expect(document.body.textContent?.includes('Regardée.')).toBe(true)
  })

  it('asks each approver to look for themself', async () => {
    const first = await render('s-two', { off: false, lookFirst: true })
    await act(async () => {
      first.look?.addEventListener('click', (event) => event.preventDefault())
      first.look?.click()
    })
    expect(first.button.hasAttribute('aria-disabled')).toBe(false)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const { button } = await render('s-two', { off: false, lookFirst: true }, 'u-theo')
    expect(button.getAttribute('aria-disabled')).toBe('true')
  })

  it('stays off when a control blocks, looked at or not', async () => {
    const { button, look } = await render('s-block', { off: true, lookFirst: true })
    await act(async () => {
      look?.addEventListener('click', (event) => event.preventDefault())
      look?.click()
    })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(
      document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Deux contrôles sont bloquants.')
  })

  it('counts the controls by result', async () => {
    await render('s-count', { off: false, lookFirst: false })
    const pills = [...document.querySelectorAll('.iv-checks__pill')].map((p) => p.textContent)
    expect(pills).toEqual(['1 conforme', '1 à regarder'])
  })
})

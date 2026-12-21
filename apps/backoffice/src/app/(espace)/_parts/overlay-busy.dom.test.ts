// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The page's address, changed by a test as a redirect would.
const where = { query: 'relancer=1&titulaire=h1' }
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(where.query),
}))

const { UrlPanel } = await import('./overlay')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as
    | HTMLButtonElement
    | undefined

describe('UrlPanel while its action runs (D3 v172 BO-44-etats, state 3)', () => {
  it('says « Criblage en cours », and a note aloud with the hour it started', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const form = h(
      'form',
      { id: 'bo44-relaunch' },
      h('input', { name: 'holderId', defaultValue: 'h1' }),
    )
    const props = {
      close: '/',
      title: 'Relancer un criblage',
      form: 'bo44-relaunch',
      submit: 'Lancer le criblage',
      busy: { label: 'Criblage en cours', note: 'Criblage de Gaspard Lemarié, depuis {{time}}.' },
      locale: 'fr',
    } as unknown as Parameters<typeof UrlPanel>[0]
    await act(async () => {
      root?.render(h(UrlPanel, props, form))
    })
    const element = document.getElementById('bo44-relaunch') as HTMLFormElement
    element.addEventListener('submit', (e) => e.preventDefault())
    const status = document.querySelector('[role="status"].bo-busynote') as HTMLElement
    expect(status.textContent).toBe('')
    await act(async () => button('Lancer le criblage')?.click())
    expect(Boolean(button('Criblage en cours'))).toBe(true)
    expect(/^Criblage de Gaspard Lemarié, depuis \d\d:\d\d\.$/.test(status.textContent ?? '')).toBe(
      true,
    )
    expect(document.querySelector('.bo-busyable')?.hasAttribute('data-busy')).toBe(true)
    // The answer is a failure (`&echec=`): the same panel, ready for « Réessayer ».
    where.query = 'relancer=1&titulaire=h1&echec=timeout'
    await act(async () => {
      root?.render(h(UrlPanel, { ...props, submit: 'Réessayer' }, form))
    })
    expect([Boolean(button('Réessayer')), Boolean(button('Criblage en cours'))]).toEqual([
      true,
      false,
    ])
    expect(status.textContent).toBe('')
  })

  it('is the clear panel with « Annuler » tertiary when asked (D0 v117, BO-44)', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const props = {
      close: '/',
      title: 'Relancer un criblage',
      form: 'bo44-relaunch',
      submit: 'Lancer le criblage',
      wide: true,
      clear: true,
      locale: 'fr',
    } as unknown as Parameters<typeof UrlPanel>[0]
    await act(async () => {
      root?.render(h(UrlPanel, props, h('form', { id: 'bo44-relaunch' })))
    })
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('false')
    expect(button('Annuler')?.classList.contains('iv-button--tertiary')).toBe(true)
  })

  it('has its « Annuler » tertiary over its scrim when the design draws it so (D3 v189 BO-94)', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const props = {
      close: '/',
      title: 'Modifier un motif de refus',
      form: 'bo94c-motif',
      submit: 'Enregistrer',
      locale: 'fr',
    } as unknown as Parameters<typeof UrlPanel>[0]
    const render = (quietCancel: boolean) =>
      act(async () => {
        root?.render(h(UrlPanel, { ...props, quietCancel }, h('form', { id: 'bo94c-motif' })))
      })
    await render(false)
    expect(button('Annuler')?.classList.contains('iv-button--tertiary')).toBe(false)
    await render(true)
    expect(button('Annuler')?.classList.contains('iv-button--tertiary')).toBe(true)
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true')
  })

  it('stays ready when its form keeps its fields, marked `data-refused` (D3 v190 BO-94)', async () => {
    where.query = 'motif=illegible'
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const props = {
      close: '/',
      title: 'Modifier un motif de refus',
      form: 'bo94c-motif',
      submit: 'Enregistrer',
      locale: 'fr',
    } as unknown as Parameters<typeof UrlPanel>[0]
    let refuse = true
    let sent = 0
    const form = h('form', {
      id: 'bo94c-motif',
      onSubmit: (e: { preventDefault: () => void; currentTarget: HTMLFormElement }) => {
        e.preventDefault()
        if (refuse) e.currentTarget.dataset.refused = ''
        else sent++
      },
    })
    await act(async () => {
      root?.render(h(UrlPanel, props, form))
    })
    const save = () => button('Enregistrer')
    await act(async () => save()?.click())
    expect([save()?.getAttribute('aria-busy'), sent]).toEqual([null, 0])
    // Corrected, it goes: the panel is busy until the answer.
    refuse = false
    await act(async () => save()?.click())
    expect([save()?.getAttribute('aria-busy'), sent]).toEqual(['true', 1])
  })
})

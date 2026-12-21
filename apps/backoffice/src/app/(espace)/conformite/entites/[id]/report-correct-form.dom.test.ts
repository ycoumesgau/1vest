// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./actions', () => ({ registryReportAction: vi.fn() }))
const { ReportCorrectForm } = await import('./report-correct-form')

/** « Corriger à la main »: a capital that is no amount is said before anything is sent (#897). */
let host: HTMLDivElement
afterEach(() => host.remove())

describe('ReportCorrectForm', () => {
  it('keeps a capital that is no amount, says why under the field, and lets a good one go', async () => {
    host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () =>
      root.render(
        h(ReportCorrectForm, {
          fileId: 'f1',
          reportId: 'r1',
          lines: [{ line: 'share_capital', legend: null }],
          options: [{ value: 'd1', label: 'PV' }],
          words: {
            value: 'Valeur retenue au dossier',
            piece: 'Sur quelle pièce',
            pieceHelp: '',
            capitalInvalid: 'Saisissez un montant en euros.',
          },
          locale: 'fr',
          before: null,
          after: null,
        }),
      ),
    )
    const form = host.querySelector('form') as HTMLFormElement
    const input = form.querySelector('input[name="value.share_capital"]') as HTMLInputElement
    // React prevents every submit of a form with an action: `data-refused` says the form kept it.
    const submit = () =>
      act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    input.value = 'deux millions'
    await submit()
    expect(form.dataset.refused).toBe('')
    expect(host.textContent?.includes('Saisissez un montant en euros.')).toBe(true)
    // Typed again as an amount: the error goes at once, and the form is no longer kept.
    input.value = '2 500 000,00'
    await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })))
    expect(host.textContent?.includes('Saisissez un montant en euros.')).toBe(false)
    delete form.dataset.refused
    await submit()
    expect(form.dataset.refused).toBeUndefined()
    await act(async () => root.unmount())
  })
})

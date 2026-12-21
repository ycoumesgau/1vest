// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ClassChoice } from './class-choice'

/**
 * Block 5's « Catégorie retenue » (D3 v223 `BO-42-categorie-refus-etats`, #1133): « Motif du
 * refus (facultatif) » appears under « Non professionnel » where the team asked to be treated as
 * professional, and only then.
 */
let host: HTMLDivElement
afterEach(() => host.remove())

const render = async (request: boolean, initial: 'retail' | null = null) => {
  host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      h(ClassChoice, {
        legend: 'Catégorie retenue',
        classes: [
          { value: 'per_se_professional', label: 'Professionnel par nature' },
          { value: 'elective_professional', label: 'Professionnel sur option' },
          { value: 'retail', label: 'Non professionnel' },
        ],
        initial,
        request,
        note: 'Retenir « Non professionnel » refuse la demande.',
        reasonLabel: 'Motif du refus',
        reason: initial ? 'Déjà dit.' : '',
        locale: 'fr',
      }),
    ),
  )
  return root
}
const reason = () => host.querySelector('textarea[name="refusal"]') as HTMLTextAreaElement | null
const radio = (v: string) => host.querySelector(`input[value="${v}"]`) as HTMLInputElement

describe('ClassChoice', () => {
  it('shows the refusal’s reason under « Non professionnel » alone, optional', async () => {
    const root = await render(true)
    expect(reason() === null).toBe(true)
    await act(async () => radio('retail').click())
    expect(reason() !== null).toBe(true)
    expect(reason()?.required).toBe(false)
    expect(reason()?.maxLength).toBe(2000)
    expect(host.textContent?.includes('refuse la demande')).toBe(true)
    await act(async () => radio('elective_professional').click())
    expect(reason() === null).toBe(true)
    await act(async () => root.unmount())
  })

  it('asks no reason where the team asked nothing, and keeps the one in force on « Modifier »', async () => {
    let root = await render(false)
    await act(async () => radio('retail').click())
    expect(reason() === null).toBe(true)
    await act(async () => root.unmount())
    host.remove()
    root = await render(true, 'retail')
    expect(reason()?.value).toBe('Déjà dit.')
    await act(async () => root.unmount())
  })
})

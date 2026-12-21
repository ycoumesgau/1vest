// INV-31 in a DOM (happy-dom): the curve's periods and « Souscrire » refused by `core`.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { Done } from '../lib/done'
import { FundHistory, StartButton } from './fund-page'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

const point = (date: string, value: number) => ({ date, value })
const periods = [
  {
    value: '1y',
    label: '1 an',
    points: [point('2025-12-31', 150), point('2026-11-13', 158.51)],
    summary: 'un an',
  },
  {
    value: '3y',
    label: '3 ans',
    points: [point('2024-01-31', 131.8), point('2025-12-31', 150), point('2026-11-13', 158.51)],
    summary: 'trois ans',
  },
]

describe('INV-31 in a page (D1 `Fonds`)', () => {
  it('opens the curve on three years and moves to one year', () => {
    mount(
      <FundHistory
        title="Historique de la valeur de la part A"
        note="Part A, en euros."
        periods={periods}
        first="3y"
        currency="EUR"
        asOf="Dernière valeur"
        locale="fr"
      />,
    )
    const radios = () => [...document.querySelectorAll('[role="radio"]')] as HTMLButtonElement[]
    expect(radios().map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([
      ['1 an', 'false'],
      ['3 ans', 'true'],
    ])
    expect((document.body.textContent ?? '').includes('trois ans')).toBe(true)
    act(() => radios()[0]?.click())
    expect(radios()[0]?.getAttribute('aria-checked')).toBe('true')
    expect((document.body.textContent ?? '').includes('un an')).toBe(true)
  })

  it('says on the page when « Souscrire » is refused', async () => {
    const refused = async (): Promise<Done> => ({ ok: false, status: 422, fields: {} })
    mount(<StartButton action={refused} label="Souscrire" failed="Refusé." locale="fr" />)
    expect(document.querySelector('[role="alert"]')).toBe(null)
    await act(async () => {
      ;(document.querySelector('button[type="submit"]') as HTMLButtonElement).click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.querySelector('[role="alert"]')?.textContent?.includes('Refusé.')).toBe(true)
  })
})

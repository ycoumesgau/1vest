// @vitest-environment happy-dom
// A generated view's key figures (#436): their names in the person's words, never core's codes,
// in the figures' card and in a table built from them.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { View } from './present'
import { GeneratedView } from './view'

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

const items = [
  { label: 'value', value: 184300.26, unit: 'EUR' as const, date: '2026-11-13' },
  { label: 'invested', value: 179120.72, unit: 'EUR' as const },
  { label: 'distributed', value: 7875, unit: 'EUR' as const },
  { label: 'gain', value: 6619.42, unit: 'EUR' as const },
]

const view: View = {
  id: 'v1',
  title: 'Votre portefeuille',
  components: [
    {
      type: 'key_figures',
      title: 'Chiffres clés',
      source: { tool: 'get_portfolio', dataset: 'totals' },
      data: { kind: 'figures', items },
    },
    {
      type: 'data_table',
      title: 'Chiffres clés en tableau',
      source: { tool: 'get_portfolio', dataset: 'totals' },
      data: {
        kind: 'table',
        columns: ['label', 'value'],
        rows: items.map((i) => [i.label, i.value]),
      },
    },
  ],
}

async function render(locale: 'fr' | 'en') {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(<GeneratedView view={view} sources={[]} audience="investor" locale={locale} />),
  )
  return host
}

describe('the key figures of a generated view', () => {
  it.each([
    ['fr', ['Valeur', 'Montant investi', 'Distributions reçues', 'Gain ou perte']],
    ['en', ['Value', 'Amount invested', 'Distributions received', 'Gain or loss']],
  ] as const)('names them in %s, in the card and in the table', async (locale, words) => {
    const host = await render(locale)
    const card = [...host.querySelectorAll('.iv-summary dt')].map((d) => d.textContent?.trim())
    expect(card).toEqual([...words])
    const cells = [...host.querySelectorAll('tbody tr')].map((r) =>
      r.querySelector('th, td')?.textContent?.trim(),
    )
    expect(cells).toEqual([...words])
  })
})

describe('the key figures’ card holds four values at most (D0 v106)', () => {
  const figures = (n: number): View => ({
    id: 'v2',
    title: 'Votre portefeuille',
    components: [
      {
        type: 'key_figures',
        title: 'Chiffres clés',
        source: { tool: 'get_portfolio', dataset: 'totals' },
        data: {
          kind: 'figures',
          items: Array.from({ length: n }, (_, i) => ({
            label: `figure_${i + 1}`,
            value: 1000 * (i + 1),
            unit: 'EUR' as const,
          })),
        },
      },
    ],
  })
  const mount = async (v: View) => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(<GeneratedView view={v} sources={[]} audience="investor" locale="fr" />),
    )
    return host
  }
  const dts = (host: HTMLElement) =>
    [...host.querySelectorAll('.iv-summary dt')].map((d) => d.textContent?.trim())

  it('draws four values on the container grid', async () => {
    const host = await mount(figures(4))
    expect(host.querySelector('.iv-summary')?.classList.contains('iv-summary--four')).toBe(true)
    expect(dts(host)).toEqual(['figure_1', 'figure_2', 'figure_3', 'figure_4'])
    expect(host.querySelector('table') === null).toBe(true)
  })

  it('keeps three values on the grid they had', async () => {
    const host = await mount(figures(3))
    expect(host.querySelector('.iv-summary')?.classList.contains('iv-summary--four')).toBe(false)
    expect(dts(host)).toHaveLength(3)
  })

  it('gives the values past four their own date of value, when they have one', async () => {
    const v = figures(5)
    const data = v.components[0]?.data
    if (data?.kind === 'figures') data.items[4] = { ...data.items[4], date: '2026-09-30' } as never
    const host = await mount(v)
    const heads = [...host.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    expect(heads).toEqual(['Libellé', 'Valeur', 'Date de valeur'])
    const cells = [...host.querySelectorAll('tbody tr th, tbody tr td')].map((c) =>
      c.textContent?.replace(/\s/g, ' ').trim(),
    )
    expect(cells).toEqual(['figure_5', '5 000 €', '30/09/2026'])
  })

  it('puts the values past four in a table under the card', async () => {
    const host = await mount(figures(6))
    expect(host.querySelector('.iv-summary')?.classList.contains('iv-summary--four')).toBe(true)
    expect(dts(host)).toEqual(['figure_1', 'figure_2', 'figure_3', 'figure_4'])
    const rows = [...host.querySelectorAll('tbody tr')].map((r) =>
      [...r.querySelectorAll('th, td')].map((c) => c.textContent?.replace(/\s/g, ' ').trim()),
    )
    expect(rows).toEqual([
      ['figure_5', '5 000 €'],
      ['figure_6', '6 000 €'],
    ])
    expect(
      host
        .querySelector('.iv-summary')
        ?.compareDocumentPosition(host.querySelector('table') as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})

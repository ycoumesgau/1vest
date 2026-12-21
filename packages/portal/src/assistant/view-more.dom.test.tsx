// @vitest-environment happy-dom
// A breakdown in a generated view (the owner, 8 December 2026): its first ten lines, then
// « Voir plus »; each chart in its own block.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { View } from './present'
import { FIRST_LINES, GeneratedView } from './view'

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

const lines = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ label: `Société ${i + 1}`, value: 1000 - i }))

const view = (n: number, type: 'bar_chart' | 'donut' = 'bar_chart'): View => ({
  id: 'v1',
  title: 'Votre portefeuille par transparence',
  components: [
    {
      type,
      title: 'Par société',
      source: { tool: 'get_look_through', dataset: 'by_company' },
      data: { kind: 'series', unit: 'EUR', estimate: true, items: lines(n) },
    },
    {
      type: 'treemap',
      title: 'Par secteur',
      source: { tool: 'get_look_through', dataset: 'by_sector' },
      data: { kind: 'series', unit: 'EUR', items: lines(3) },
    },
  ],
})

async function render(n: number, type: 'bar_chart' | 'donut' = 'bar_chart') {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <GeneratedView view={view(n, type)} sources={[]} audience="investor" locale="fr" />,
    ),
  )
  return host
}

const bars = (host: HTMLElement) => host.querySelectorAll('.iv-bars > li').length

describe('a breakdown in a view', () => {
  it('shows its first ten lines, then all of them on « Voir plus », and back', async () => {
    const host = await render(25)
    expect(bars(host)).toBe(FIRST_LINES)
    const more = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.startsWith('Voir plus'),
    )
    expect(more?.textContent).toBe('Voir plus (15)')
    expect(more?.getAttribute('aria-expanded')).toBe('false')
    const controlled = more?.getAttribute('aria-controls') ?? ''
    expect(controlled !== '' && more?.closest('.iv-view__part')?.id === controlled).toBe(true)
    await act(async () => more?.click())
    expect(bars(host)).toBe(25)
    expect(more?.textContent).toBe('Voir moins')
    await act(async () => more?.click())
    expect(bars(host)).toBe(FIRST_LINES)
  })

  it('offers nothing more under ten lines, and puts each chart in its own block', async () => {
    const host = await render(FIRST_LINES)
    expect(bars(host)).toBe(FIRST_LINES)
    expect(
      [...host.querySelectorAll('button')].some((b) => b.textContent?.startsWith('Voir')),
    ).toBe(false)
    expect(host.querySelectorAll('.iv-view__part').length).toBe(2)
  })

  it('gathers the lines folded of a donut in one slice, so its shares are of the whole', async () => {
    const host = await render(25, 'donut')
    const labels = [...host.querySelectorAll('li > span')].map((x) => x.textContent)
    expect(labels.includes('15 autres')).toBe(true)
    expect(labels.includes('Société 10')).toBe(true)
    expect(labels.includes('Société 11')).toBe(false)
  })

  it('reads a view kept from before ranked too, « Voir plus » included', async () => {
    // A conversation reopened, or a pin, from before `core` ranked its series: as it was kept.
    const kept: View = {
      id: 'v2',
      title: 'Votre exposition par pays',
      components: [
        {
          type: 'bar_chart',
          title: 'Par pays',
          source: { tool: 'get_look_through', dataset: 'by_country' },
          data: {
            kind: 'series',
            unit: 'EUR',
            items: [
              { label: 'Divers', value: 4000 },
              { label: 'Autres', value: 5000 },
              ...lines(12).reverse(),
              { label: 'Lituanie', value: 0 },
            ],
          },
        },
      ],
    }
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(<GeneratedView view={kept} sources={[]} audience="investor" locale="fr" />),
    )
    const read = () => [...host.querySelectorAll('.iv-bars__label')].map((x) => x.textContent ?? '')
    expect(read()).toEqual(lines(10).map((l) => l.label))
    const more = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.startsWith('Voir plus'),
    )
    await act(async () => more?.click())
    expect(read()).toEqual([...lines(12).map((l) => l.label), 'Autres', 'Divers'])
  })
})

// @vitest-environment happy-dom
// One chart's own « Épingler » in a view of several (D0 v144; the owner, 8 December 2026).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Dataset, View } from './present'
import { type ChartPin, GeneratedView } from './view'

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

const series: Dataset = { kind: 'series', unit: 'EUR', items: [{ label: 'France', value: 10 }] }

const view: View = {
  id: 'v1',
  title: 'Où sont investis vos fonds',
  components: [
    { type: 'bar_chart', title: 'Par pays', source: { tool: 'a', dataset: 'b' }, data: series },
    { type: 'donut', title: null, source: { tool: 'a', dataset: 'c' }, data: series },
    {
      type: 'data_table',
      title: 'Le détail',
      source: { tool: 'a', dataset: 'd' },
      data: { kind: 'table', columns: ['label'], rows: [['France']] },
    },
  ],
}

async function render(chartPin: (i: number) => ChartPin | undefined) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root?.render(
      <GeneratedView
        view={view}
        sources={[]}
        audience="investor"
        chartPin={chartPin}
        locale="fr"
      />,
    ),
  )
  return [...host.querySelectorAll<HTMLElement>('.iv-view__part')]
}

describe('a chart’s own pin', () => {
  it('sits right of each chart’s title, named by it, and pins that chart', async () => {
    const onPin = vi.fn()
    const parts = await render(() => ({ pinned: false, onPin }))
    const heads = parts.map((p) => p.querySelector('figcaption.iv-chart__head'))
    // The table has no caption to carry it: only the two charts are pinned one by one.
    expect(heads.map((h) => h !== null)).toEqual([true, true, false])
    const button = heads[0]?.querySelector('.iv-chart__pin button')
    expect(button?.textContent).toBe('Épingler « Par pays » à l’accueil')
    // A chart with no title is named by its view.
    expect(heads[1]?.querySelector('.iv-chart__pin button')?.textContent).toBe(
      'Épingler « Où sont investis vos fonds » à l’accueil',
    )
    // The list is named by the title alone, never by the button's words.
    const list = parts[0]?.querySelector('.iv-bars')
    const label = document.getElementById(list?.getAttribute('aria-labelledby') ?? '')
    expect(label?.className).toBe('iv-chart__title')
    await act(async () => (button as HTMLButtonElement).click())
    expect(onPin).toHaveBeenCalledTimes(1)
  })

  it('says pinned with « Retirer », in progress, or the home full with its reason', async () => {
    const onUnpin = vi.fn()
    const states: ChartPin[] = [
      { pinned: true, onPin: vi.fn(), onUnpin },
      { pinned: false, pinning: true, onPin: vi.fn() },
    ]
    let parts = await render((i) => states[i])
    const pinned = parts[0]?.querySelector('.iv-chart__pin')
    expect(pinned?.querySelector('.iv-view__pinned')?.textContent).toBe('Épinglé à l’accueil')
    const remove = pinned?.querySelector('button')
    expect(remove?.textContent).toBe('Retirer « Par pays » de l’accueil')
    await act(async () => (remove as HTMLButtonElement).click())
    expect(onUnpin).toHaveBeenCalledTimes(1)
    const busy = parts[1]?.querySelector('.iv-chart__pin button')
    expect([busy?.getAttribute('aria-busy'), busy?.textContent?.endsWith(', en cours')]).toEqual([
      'true',
      true,
    ])
    act(() => root?.unmount())
    const onPin = vi.fn()
    parts = await render(() => ({ pinned: false, max: 12, onPin }))
    const capped = parts[0]?.querySelector<HTMLButtonElement>('.iv-chart__pin button')
    const note = document.getElementById(capped?.getAttribute('aria-describedby') ?? '')
    expect([
      capped?.getAttribute('aria-disabled'),
      note?.className,
      note?.getAttribute('role'),
    ]).toEqual(['true', 'iv-chart__capnote', 'status'])
    expect(note?.textContent?.startsWith('Vous avez déjà épinglé 12 vues, le maximum.')).toBe(true)
    await act(async () => capped?.click())
    expect(onPin).not.toHaveBeenCalled()
  })

  it('gives every kind of chart its pin: bars, ring, treemap, line, timeline', async () => {
    const source = { tool: 'a', dataset: 'b' }
    const kinds: View = {
      id: 'v2',
      title: 'Cinq graphiques',
      components: [
        { type: 'bar_chart', title: 'Barres', source, data: series },
        { type: 'donut', title: 'Anneau', source, data: series },
        { type: 'treemap', title: 'Carte', source, data: series },
        {
          type: 'line_chart',
          title: 'Courbe',
          source,
          data: {
            kind: 'line',
            unit: 'EUR',
            label: 'VL',
            points: [
              { date: '2026-01-01', value: 1 },
              { date: '2026-06-30', value: 2 },
            ],
          },
        },
        {
          type: 'timeline',
          title: 'Flux',
          source,
          data: {
            kind: 'events',
            items: [{ date: '2026-03-01', kind: 'capital_call', amount: -10, label: 'Appel' }],
          },
        },
      ],
    }
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <GeneratedView
          view={kinds}
          sources={[]}
          audience="investor"
          chartPin={() => ({ pinned: false, onPin: vi.fn() })}
          locale="fr"
        />,
      ),
    )
    const named = [...host.querySelectorAll('.iv-chart__head .iv-chart__title')].map(
      (t) => t.textContent,
    )
    expect(named).toEqual(['Barres', 'Anneau', 'Carte', 'Courbe', 'Flux'])
    expect(host.querySelectorAll('.iv-chart__pin button').length).toBe(5)
  })

  it('names a chart with no title by its view, never by an empty caption', async () => {
    const parts = await render(() => undefined)
    const caption = parts[1]?.querySelector('figcaption')
    expect([caption?.textContent, caption?.querySelector('.iv-sr') !== null]).toEqual([
      'Où sont investis vos fonds',
      true,
    ])
  })

  it('draws no pin without one, as on a home or in the back office', async () => {
    const parts = await render(() => undefined)
    expect(parts.some((p) => p.querySelector('.iv-chart__head, .iv-chart__pin') !== null)).toBe(
      false,
    )
  })
})

// What the LP « Portefeuille » and INV-67 ask of the kit (#721 points 24 and 25.4): ChartTimeline
// gives way to its open data table where its bars need more than the box (D1 suite v9
// `MPortefeuilleInstit`), ChartLine dates its axis by quarter (D1 v286 `Engagements`), and a
// step's foot says its own done state (D1 v248 `EngagementEtats`).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChartLine, ChartTimeline } from './business/charts'
import { ActionBar } from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const mount = (node: React.ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

type Report = (entries: { contentRect: { width: number } }[]) => void
let observed: { node: Element; report: Report }[] = []
/** Every box measures `width`, as a ResizeObserver reports it; `resize` reports another. */
const boxes = (width: number) => {
  observed = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: Report) {}
      observe(node: Element) {
        observed.push({ node, report: this.callback })
        this.callback([{ contentRect: { width } }])
      }
      disconnect() {
        observed = observed.filter((o) => o.report !== this.callback)
      }
    },
  )
}
/** The window resized: every box still in the page reports its new width. */
const resize = (width: number) =>
  act(() => {
    for (const o of observed) if (o.node.isConnected) o.report([{ contentRect: { width } }])
  })

const PERIODS = ['2024', 'T1 25', 'T2 25', 'T3 25', 'T4 25', 'T1 26', 'T2 26', 'T3 26'].map(
  (label, i) => ({ label, call: 10 + i, dist: i % 2 ? 3 : 0 }),
)
const timeline = (compactTable?: boolean, periods = PERIODS) => (
  <ChartTimeline
    id="flows"
    title="Appels et distributions"
    periods={periods}
    asOf="Au 30/09/2026"
    format={(v) => (v > 0 ? `+${v}` : String(v))}
    headers={['Période', 'Appelé', 'Distribué']}
    spread
    compactTable={compactTable}
    locale="fr"
  />
)

describe('ChartTimeline, its table on a phone', () => {
  it('shows the table open and no bars where they need more than the box (390 px)', () => {
    boxes(342)
    const host = mount(timeline(true))
    expect(host.querySelector('svg')).toBe(null)
    expect(host.querySelector('.iv-chartlegend')).toBe(null)
    const details = host.querySelector('details')
    expect(details?.open).toBe(true)
    expect(host.querySelectorAll('tbody tr').length).toBe(PERIODS.length)
    expect(host.querySelector('figcaption')?.textContent).toBe('Appels et distributions')
  })

  it('keeps the bars and a closed table where they fit (1280 px)', () => {
    boxes(1180)
    const host = mount(timeline(true))
    expect(host.querySelector('svg') !== null).toBe(true)
    expect(host.querySelector('details')?.open).toBe(false)
  })

  it('goes back to the bars when the box widens again, and to the table when it narrows', () => {
    boxes(342)
    const host = mount(timeline(true))
    expect(host.querySelector('svg')).toBe(null)
    resize(1180)
    expect(host.querySelector('svg') !== null).toBe(true)
    expect(host.querySelector('details')?.open).toBe(false)
    resize(342)
    expect(host.querySelector('svg')).toBe(null)
    expect(host.querySelector('details')?.open).toBe(true)
  })

  it('keeps the bars on a wide screen with more than eight periods: they scroll', () => {
    boxes(1180)
    const many = [...PERIODS, ...PERIODS.map((p) => ({ ...p, label: `${p.label} b` }))]
    const host = mount(timeline(true, many))
    expect(host.querySelector('svg') !== null).toBe(true)
    expect(host.querySelector('details')?.open).toBe(false)
  })

  it('without the prop, scrolls the bars on a phone as before, the same markup', () => {
    boxes(342)
    const without = mount(timeline()).innerHTML
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const off = mount(timeline(false)).innerHTML
    expect(without).toBe(off)
    expect(without.includes('<svg')).toBe(true)
    expect(without.includes('<details open')).toBe(false)
    expect(without.includes('class="iv-flow__scroll"')).toBe(true)
    expect(without.includes('class="iv-chartlegend"')).toBe(true)
  })
})

const line = (dates: string[], ticks?: 'quarter') => (
  <ChartLine
    title="Valeur des parts et montants payés"
    series={[
      {
        name: 'Valeur',
        points: dates.map((date, i) => ({ date, value: 100 + i })),
        format: String,
      },
    ]}
    summary="Résumé"
    asOf="Au 30/09/2026"
    ticks={ticks}
    locale="fr"
  />
)
const axis = (host: HTMLElement) =>
  // The axis's dates, under the plot: not the reading's tooltip, which writes a date too.
  [...host.querySelectorAll('svg text.tick[y="224"]')]
    .map((t) => t.textContent ?? '')
    .filter((t) => /\d{4}$/.test(t))

describe('ChartLine, its dates by quarter', () => {
  const QUARTERS = ['2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30']

  it('writes « T2 2025 … T2 2026 » when every point is a quarter end', () => {
    boxes(900)
    expect(axis(mount(line(QUARTERS, 'quarter')))).toEqual([
      'T2 2025',
      'T3 2025',
      'T4 2025',
      'T1 2026',
      'T2 2026',
    ])
  })

  it('keeps the months when a point is not a quarter end, or without the prop', () => {
    boxes(900)
    const months = axis(mount(line(QUARTERS)))
    expect(months.some((t) => t.startsWith('T'))).toBe(false)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const mixed = axis(mount(line([...QUARTERS.slice(0, 4), '2026-05-15'], 'quarter')))
    expect(mixed.some((t) => /^T\d /.test(t))).toBe(false)
  })
})

describe('ActionLeft, its own done state', () => {
  const bar = (doneSay?: string, left = 0) => (
    <ActionBar
      total={3}
      left={left}
      next={{ name: 'Fiscalité', href: '#tax' }}
      nature="groups"
      doneSay={doneSay}
      action={{ label: 'Continuer' }}
      locale="fr"
    />
  )
  it('says « Engagement complet » once nothing is left', () => {
    const host = mount(bar('Engagement complet'))
    expect(host.querySelector('.iv-actionbar__count')?.textContent).toBe('Engagement complet')
  })
  it('counts what is left while a point is, the done sentence kept for the end', () => {
    const host = mount(bar('Engagement complet', 2))
    expect(host.querySelector('.iv-actionbar__count')?.textContent?.includes('Engagement')).toBe(
      false,
    )
  })
  it('says the kit’s sentence without it', () => {
    const host = mount(bar())
    expect(host.querySelector('.iv-actionbar__count')?.textContent).toBe('Tout est accepté')
  })
})

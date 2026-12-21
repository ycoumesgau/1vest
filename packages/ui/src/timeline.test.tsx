// ChartTimeline in a screen's words (#648, D1 v236 `Engagements`): its own legend, a note inside
// the figure, the periods spread across the box. By default nothing changes: the kit's legend, no
// note, a period's step at 96 px at most and the figure at its width.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChartTimeline, type FlowPeriod } from './business/charts'

const periods: FlowPeriod[] = [
  { label: 'T1 2026', call: 45, dist: 0 },
  { label: 'T3 2026', call: 30, dist: 3 },
  { label: 'T4 2026', call: 30, dist: 0, planned: true },
]
const chart = (props: Partial<Parameters<typeof ChartTimeline>[0]> = {}) =>
  renderToStaticMarkup(
    <ChartTimeline
      id="flux"
      title="Appels et distributions"
      periods={periods}
      asOf="Chiffres au 02/12/2026"
      format={String}
      headers={['Trimestre', 'Appels (k€)', 'Distributions (k€)']}
      {...props}
    />,
  )
const legend = (html: string) =>
  [...html.matchAll(/<li><i[^>]*><\/i>(.*?)<\/li>/g)].map(([, label]) => label)
// The x of each period's call bar: the step between two periods.
const steps = (html: string) => {
  const xs = [...html.matchAll(/<rect class="bar-(?:call|plan)" x="([\d.]+)"/g)].map(([, x]) =>
    Number(x),
  )
  return xs.slice(1).map((x, i) => x - (xs[i] ?? 0))
}

describe('ChartTimeline in a screen’s words (#648)', () => {
  it('keeps the kit’s legend, no note and its width by default', () => {
    const html = chart()
    expect(legend(html)).toEqual(['Appels de fonds', 'Distributions', 'Appel prévu'])
    expect(html.includes('iv-chart__note')).toBe(false)
    expect(html.startsWith('<figure class="iv-chart iv-flow"><figcaption')).toBe(true)
    // 580 px measured, three periods: 96 px each at most.
    expect(steps(html)).toEqual([96, 96])
  })

  it('names its legend in the screen’s words, each one or some', () => {
    const html = chart({
      legend: {
        calls: 'Appels de fonds payés',
        dists: 'Distributions reçues',
        planned: 'Appel de fonds à payer',
      },
    })
    expect(legend(html)).toEqual([
      'Appels de fonds payés',
      'Distributions reçues',
      'Appel de fonds à payer',
    ])
    expect(legend(chart({ legend: { dists: 'Distributions reçues' } }))).toEqual([
      'Appels de fonds',
      'Distributions reçues',
      'Appel prévu',
    ])
  })

  it('puts the note inside the figure, after the bars and before the date', () => {
    const html = chart({ footnote: 'Seuls les appels et les distributions annoncés figurent ici.' })
    const note = html.indexOf(
      '<p class="iv-chart__note">Seuls les appels et les distributions annoncés figurent ici.</p>',
    )
    expect(note > html.indexOf('</svg>')).toBe(true)
    expect(note < html.indexOf('Chiffres au 02/12/2026')).toBe(true)
    expect(html.indexOf('</figure>') > note).toBe(true)
  })

  it('spreads the periods across the box and drops the figure’s width when asked', () => {
    const html = chart({ spread: true })
    expect(html.startsWith('<figure class="iv-chart iv-flow" style="max-width:none">')).toBe(true)
    // (580 - 48) / 3 periods.
    expect(steps(html).map((s) => Math.round(s * 100) / 100)).toEqual([177.33, 177.33])
  })

  it('keeps « (prévu) » for a screen reader only: the visible label has none', () => {
    const html = chart({ spread: true })
    expect(html.includes('>T4 2026</text>')).toBe(true)
    expect(html.includes('T4 2026 (prévu)')).toBe(true)
  })
})

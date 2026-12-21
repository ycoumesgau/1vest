// BarChart (D1 `Fonds`, « Répartition par secteur »): the parts of one whole in one colour, the
// date the figures are read from under the bars, as the server renders it.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BarChart } from './app/content'

const chart = (more: Partial<Parameters<typeof BarChart>[0]> = {}) =>
  renderToStaticMarkup(
    <BarChart
      id="s"
      title="Répartition par secteur"
      bars={[
        { label: 'Industrie', value: 2600, display: '26 %' },
        { label: 'Finance', value: 900, display: '9 %' },
      ]}
      labelHeader="Secteur"
      valueHeader="Part"
      {...more}
    />,
  )

describe('BarChart', () => {
  it('colours each bar apart by default, and all alike for the parts of one whole', () => {
    expect(chart().includes('var(--data-2)')).toBe(true)
    const one = chart({ single: true })
    expect(one.includes('var(--data-2)')).toBe(false)
    expect(one.match(/var\(--data-1\)/g)?.length).toBe(2)
  })

  it('dates the figures under the bars, before the table', () => {
    expect(chart().includes('iv-chart__asof')).toBe(false)
    const dated = chart({ asOf: 'Rapport de gestion au 30/06/2026' })
    const at = dated.indexOf('Rapport de gestion au 30/06/2026')
    expect(at > dated.indexOf('</ul>') && at < dated.indexOf('<details>')).toBe(true)
    expect(dated.includes('class="iv-chart__asof"')).toBe(true)
  })

  it('puts what the figure adds under its bars, before its date (BO-12, D3 v162)', () => {
    const html = chart({
      after: <dl className="iv-kv">De la signature aux parts émises</dl>,
      asOf: 'Au 12/11/2026',
    })
    const at = html.indexOf('De la signature aux parts émises')
    expect(at > html.indexOf('</ul>') && at < html.indexOf('Au 12/11/2026')).toBe(true)
  })
})

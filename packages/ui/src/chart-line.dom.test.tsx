// ChartLine's note under the plot: R2 alone by default, or the consumer's `footnote` before it
// (D1 v286 `Engagements`, #573); the data table's heads, the series' or the screen's own.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ChartLine } from './business/charts'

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

const DATES = ['2026-03-31', '2026-06-30', '2026-09-30']
const points = (values: number[]) => values.map((value, i) => ({ date: DATES[i] ?? '', value }))
const render = (footnote?: string, table?: { headers: string[] }) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <ChartLine
        title="Valeur des parts et montants payés"
        series={[
          { name: 'Valeur', points: points([0, 606, 612]), format: String },
          { name: 'Payé net', points: points([0, 600, 600]), format: String },
        ]}
        summary="Résumé"
        asOf="Valeurs de part au 30/09/2026"
        zeroBased
        footnote={footnote}
        table={table}
        locale="fr"
      />,
    ),
  )
  return host
}
const notes = (host: HTMLElement) =>
  [...host.querySelectorAll('.iv-chart__note')].map((n) => n.textContent)

describe('ChartLine, its note', () => {
  it('writes R2 alone without a footnote', () => {
    const host = render()
    expect(notes(host)).toEqual([
      'Les performances passées ne préjugent pas des performances futures.',
    ])
  })

  it('writes the footnote before R2, the data table kept', () => {
    const host = render('L’écart entre les deux courbes est le gain ou la perte à date.')
    expect(notes(host)).toEqual([
      'L’écart entre les deux courbes est le gain ou la perte à date. Les performances passées ne préjugent pas des performances futures.',
    ])
    const heads = [...host.querySelectorAll('details th')].map((th) => th.textContent)
    expect(heads).toEqual(['Date', 'Valeur', 'Payé net'])
  })

  it('heads the data table with the screen’s own words when given', () => {
    const host = render(undefined, { headers: ['Trimestre', 'Valeur des parts', 'Payé'] })
    const heads = [...host.querySelectorAll('details th')].map((th) => th.textContent)
    expect(heads).toEqual(['Trimestre', 'Valeur des parts', 'Payé'])
  })
})

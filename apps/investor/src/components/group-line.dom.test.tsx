// « 1 an » on the LP team's line (D1 v286 `Engagements`): a year back from the last quarter end,
// that end included; « Depuis l'origine » every point `core` gave.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { GroupLine } from './group-line'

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

const DATES = ['2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30']
const render = () => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <GroupLine
        points={DATES.map((date, i) => ({ date, value: i * 100_000, paid: i * 90_000 }))}
        texts={{
          title: 'Valeur des parts et montants payés',
          note: 'En milliers d’euros.',
          value: 'Valeur',
          paid: 'Payé net',
          summary: 'Résumé',
          footnote: 'L’écart.',
          k: '{{n}} k€',
          headers: ['Date', 'Valeur', 'Payé net'],
          asOf: 'Valeurs de part au 30/09/2026',
          periods: { y1: '1 an', all: 'Depuis l’origine' },
        }}
        locale="fr"
      />,
    ),
  )
  return host
}
const dates = (host: HTMLElement) =>
  [...host.querySelectorAll('details tbody tr')].map((tr) => tr.querySelector('td')?.textContent)

describe('GroupLine, its periods', () => {
  it('keeps the last year, its first quarter end included, on « 1 an »', () => {
    const host = render()
    expect(dates(host).length).toBe(6)
    const y1 = [...host.querySelectorAll('[role="radio"]')].find((b) =>
      b.textContent?.startsWith('1'),
    ) as HTMLElement | undefined
    act(() => y1?.click())
    expect(dates(host)).toEqual([
      '30/09/2025',
      '31/12/2025',
      '31/03/2026',
      '30/06/2026',
      '30/09/2026',
    ])
    const cells = [...host.querySelectorAll('details tbody tr')].at(-1)?.textContent
    expect(cells).toBe('30/09/2026500,0 k€450,0 k€')
  })

  it('dates its axis by quarter, as v286 draws (« T3 2026 »)', () => {
    const host = render()
    const ticks = [...host.querySelectorAll('svg text.tick')].map((t) => t.textContent ?? '')
    expect(ticks.some((t) => /^T\d 20\d\d$/.test(t))).toBe(true)
  })
})

// INV-22 (D1 v236 `Transparence`): the list filtered by fund and by name.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { type LookRow, LookThroughList } from './look-through'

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

const WORDS = {
  fund: 'Fonds',
  all: 'Tous vos fonds',
  search: 'Rechercher une société',
  placeholder: 'Nom de la société',
  caption: 'Lignes détenues à travers vos fonds',
  captionNote: 'Triées par exposition estimée.',
  cols: {
    name: 'Société ou transaction',
    sector: 'Secteur, pays',
    fund: 'Fonds',
    weight: 'Poids dans le fonds',
    exposure: 'Votre exposition',
    source: 'Source',
  },
  estimate: 'Estimation',
  noEstimate: 'Non estimée',
  searchEmpty: {
    title: 'Aucune société trouvée',
    body: 'Aucune ligne ne correspond à « {{query}} » dans les rapports de vos fonds.',
    clear: 'Effacer la recherche',
  },
}

const row = (name: string, funds: string[], exposure: string | null): LookRow => ({
  key: name,
  name,
  note: null,
  sector: 'Santé',
  country: 'France',
  funds: funds.map((id) => ({ id, name: `Fonds ${id}`, weight: '1 %' })),
  exposure,
  estimateNote: null,
  source: { label: 'Rapport au 30/06/2026', href: '/documents/d' },
})

const ROWS: LookRow[] = [
  row('Feniolume', ['a', 'b'], '≈ 5 658 €'),
  row('Yarolore', ['a'], '≈ 3 186 €'),
  {
    ...row('Istogost', ['b'], null),
    funds: [{ id: 'b', name: 'Fonds b', weight: '6,3 %' }],
    estimateNote: 'Poids publié sur le coût investi, pas sur la valeur : exposition non estimée',
  },
  // Held through a fund on value and one on cost: each fund's estimate, or its absence.
  {
    ...row('Mixte', ['a', 'b'], '≈ 1 000 €'),
    funds: [
      { id: 'a', name: 'Fonds a', weight: '2 %', exposure: '≈ 1 000 €' },
      { id: 'b', name: 'Fonds b', weight: '3 %', exposure: null },
    ],
  },
]

function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <LookThroughList
        rows={ROWS}
        funds={[
          { id: 'a', name: 'Fonds a' },
          { id: 'b', name: 'Fonds b' },
        ]}
        words={WORDS}
        footnote="1 ligne sans estimation"
        locale="fr"
      />,
    ),
  )
}

const names = () => [...document.querySelectorAll('tbody b')].map((b) => b.textContent)

function pickFund(value: string) {
  const select = document.querySelector('select') as HTMLSelectElement
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

function search(text: string) {
  const input = document.querySelector('input[type="search"], input') as HTMLInputElement
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('LookThroughList', () => {
  it('lists every line in the order core gave, with the estimate or its absence', () => {
    mount()
    expect(names()).toEqual(['Feniolume', 'Yarolore', 'Istogost', 'Mixte'])
    const text = document.body.textContent ?? ''
    expect(text.includes('≈ 5 658 €')).toBe(true)
    expect(text.includes('Non estimée')).toBe(true)
    // D1 v242: why the line has no estimate, under its name; its numeric cells keep their value.
    const botify = document.querySelectorAll('tbody tr')[2]
    const first = botify?.querySelector('td')?.textContent ?? ''
    expect(first.includes('Poids publié sur le coût investi')).toBe(true)
    const cells = [...(botify?.querySelectorAll('td.is-num') ?? [])].map((c) => c.textContent)
    expect(cells).toEqual(['6,3 %', 'Non estimée'])
    // A line whose funds do not all give one shows each fund's, not a total badge.
    const mixed = document.querySelectorAll('tbody tr')[3]?.textContent ?? ''
    expect(mixed.includes('≈ 1 000 €')).toBe(true)
    expect(mixed.includes('Non estimée')).toBe(true)
    expect(mixed.includes('Estimation')).toBe(false)
    expect(text.includes('1 ligne sans estimation')).toBe(true)
  })
  it('keeps the lines held through the chosen fund', () => {
    mount()
    pickFund('b')
    expect(names()).toEqual(['Feniolume', 'Istogost', 'Mixte'])
    pickFund('')
    expect(names()).toEqual(['Feniolume', 'Yarolore', 'Istogost', 'Mixte'])
  })
  it('finds a name whatever its case, and says when nothing matches', () => {
    mount()
    search('YARO')
    expect(names()).toEqual(['Yarolore'])
    search('zzz')
    expect(names()).toEqual([])
    // D1 v241: the table gives way to « Aucune société trouvée », which clears the search.
    const text = document.body.textContent ?? ''
    expect(text.includes('Aucune ligne ne correspond à « zzz »')).toBe(true)
    const clear = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Effacer la recherche',
    )
    expect(clear).toBeTruthy()
    act(() => clear?.click())
    expect(names()).toEqual(['Feniolume', 'Yarolore', 'Istogost', 'Mixte'])
  })
})

// INV-30 in a DOM (happy-dom): the view, the type, the search, and « Afficher tous les fonds ».

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { cardOf } = await import('../lib/catalogue')
const { texts } = await import('../lib/text')
const { Catalogue } = await import('./catalogue')

import type { Fund } from '../lib/core'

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

const x = texts('fr')
const fund = (id: string, name: string, over: Partial<Fund> = {}) =>
  ({
    id,
    name,
    shortName: name,
    legalForm: 'FCPR fiscal',
    status: 'open',
    fundType: 'evergreen',
    isEltif: false,
    eltifSince: null,
    riskIndicator: null,
    horizonYears: null,
    dealingCalendar: null,
    openForSubscription: true,
    simulated: false,
    shareClasses: [{ id: `${id}-a`, code: 'A', currency: 'EUR', minimumAmount: 1_000_000 }],
    reservedClasses: 0,
    ...over,
  }) as unknown as Fund

const closed = (n: number) =>
  fund(`f-c${n}`, `Fonds fermé ${n}`, {
    openForSubscription: false,
    status: 'closed',
    dealingCalendar: { subscriptionEnd: '2024-06-30' },
    shareClasses: [
      {
        id: `c${n}-a`,
        code: 'A',
        currency: 'EUR',
        minimumAmount: null,
        nav: { value: '128.2', date: '2026-10-30' },
      },
    ] as unknown as Fund['shareClasses'],
  })
const cards = [
  fund('f-1', '1vest Capital Europe 3'),
  fund('f-2', '1vest Momentum Europe 2026', { legalForm: 'FCPI' }),
  fund('f-3', 'VYO (1vest Yield Opportunities)', {
    adviserOnly: true,
    simulated: true,
  }),
  fund('f-g4', '1vest Scale-up Fund IV', { legalForm: 'SLP', shareClasses: [] }),
  ...[1, 2, 3, 4, 5].map(closed),
].map((f) => cardOf(f, x, true))

function mount() {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(<Catalogue cards={cards} total={41} view="open" locale="fr" />))
}

const names = () => [...document.querySelectorAll('.iv-fund__name')].map((n) => n.textContent ?? '')
const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name) as HTMLButtonElement
const live = () => document.querySelector('[aria-live="polite"]')?.textContent ?? ''
const tick = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
function type(form: string, query: string) {
  const select = document.querySelector('select') as HTMLSelectElement
  act(() => {
    select.value = form
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const search = document.querySelector('input[type="search"]') as HTMLInputElement
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(search, query)
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('INV-30 in a page (D1 `Catalogue`)', () => {
  it('shows the funds open to you, each with its action, R1 and the simulated mark', () => {
    mount()
    expect(names()).toEqual([
      '1vest Capital Europe 3',
      '1vest Momentum Europe 2026',
      'VYO (1vest Yield Opportunities)',
    ])
    const actions = [...document.querySelectorAll('.iv-fund__foot a')].map((a) => a.textContent)
    expect(actions).toEqual(['Souscrire', 'Souscrire', 'Voir le fonds'])
    expect(text().includes('Ce fonds se souscrit uniquement avec un conseiller.')).toBe(true)
    expect(text().includes('Les rendements ne sont ni garantis')).toBe(true)
    expect(
      text().includes(
        'Exemple de démonstration\u00a0: les données de VYO (1vest Yield Opportunities) sont en partie simulées.',
      ),
    ).toBe(true)
    expect(text().includes('41 fonds, dont les fonds fermés')).toBe(true)
    expect(live()).toBe('')
  })

  it('opens every fund in three counted sections, three closed ones first (D1 `CatalogueTous`)', async () => {
    mount()
    act(() => button('Afficher tous les fonds').click())
    await tick()
    const headings = [...document.querySelectorAll('h2')].map((h) => h.textContent)
    expect(headings).toEqual([
      'Ouverts pour vous',
      'Réservés à d’autres investisseurs',
      'Fermés à la souscription',
    ])
    expect(document.activeElement?.textContent).toBe('Ouverts pour vous')
    expect(new URL(window.location.href).searchParams.get('vue')).toBe('tous')
    expect(text().includes('3\u00a0fonds')).toBe(true)
    expect(text().includes('Ce fonds est réservé aux investisseurs professionnels.')).toBe(true)
    expect(text().includes('5\u00a0fonds. Leur période de souscription est terminée')).toBe(true)
    expect(names().length).toBe(3 + 1 + 3)
    expect(text().includes('Fermé depuis2024')).toBe(true)
    act(() => button('Afficher les 2 autres fonds fermés').click())
    expect(names().length).toBe(3 + 1 + 5)
  })

  it('narrows by type and by name, tells the count, and says when nothing is left', () => {
    mount()
    type('FCPI', '')
    expect(names()).toEqual(['1vest Momentum Europe 2026'])
    expect(live()).toBe('1\u00a0fonds trouvé')
    type('FCPI', 'dette')
    expect(names()).toEqual([])
    expect(text().includes('Aucun fonds ouvert ne correspond')).toBe(true)
    expect(
      text().includes(
        'Aucun fonds ouvert pour vous n’est un FCPI dont le nom contient «\u00a0dette\u00a0».',
      ),
    ).toBe(true)
    expect(button('Afficher tous les fonds')).toBe(undefined)
    act(() => button('Chercher dans tous les fonds').click())
    expect(text().includes('Aucun des 41\u00a0fonds n’est un FCPI dont le nom contient')).toBe(true)
    expect(button('Chercher dans tous les fonds')).toBe(undefined)
    act(() => button('Effacer les filtres').click())
    expect(names().length).toBe(3 + 1 + 3)
    expect((document.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('')
  })

  it('with nothing open to you, keeps only the view choice and offers every fund (D1 `CatalogueVideOuverts`)', () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    const shut = [1, 2].map(closed).map((f) => cardOf(f, x, false))
    act(() =>
      root?.render(
        <Catalogue cards={shut} total={2} view="open" banner={<p>Bandeau</p>} locale="fr" />,
      ),
    )
    expect(text().includes('Aucun fonds n’est ouvert pour vous en ce moment')).toBe(true)
    expect(text().includes('Bandeau')).toBe(false)
    expect(document.querySelector('select')).toBe(null)
    expect(document.querySelector('input[type="search"]')).toBe(null)
    expect(button('Effacer les filtres')).toBe(undefined)
    act(() => button('Voir tous les fonds').click())
    expect(names().length).toBe(2)
    expect(document.querySelector('input[type="search"]') !== null).toBe(true)
    expect(text().includes('Bandeau')).toBe(true)
  })

  it('with no fund at all, shows no view, filter or search and leads to the portfolio (D1 `CatalogueVide`)', () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(<Catalogue cards={[]} total={0} view="all" locale="fr" />))
    expect(text().includes('Aucun fonds n’est présenté pour le moment')).toBe(true)
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(document.querySelector('input[type="search"]')).toBe(null)
    expect(button('Effacer les filtres')).toBe(undefined)
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Voir mon portefeuille',
    )
    expect(link?.getAttribute('href')).toBe('/portefeuille')
  })
})

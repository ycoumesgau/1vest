// @vitest-environment happy-dom
// PAR-40 « Fonds » (D2 v137): the view, the search and the states that change the page.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Card } from '../lib/catalogue'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { FundCatalogue } = await import('./fund-catalogue')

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
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

const card = (id: string, over: Partial<Card> = {}): Card => ({
  id,
  name: `Fonds ${id}`,
  search: `fonds ${id}`,
  family: null,
  kinds: ['FCPR'],
  line: 'Private Equity · FCPR evergreen',
  badge: { label: 'Ouvert à votre cabinet', tone: 'success' },
  description: null,
  facts: [{ label: 'Parts ouvertes', value: 'A' }],
  asOf: [],
  why: null,
  action: {
    label: 'Nouvelle souscription',
    href: `/souscriptions/nouvelle?part=${id}`,
    primary: true,
  },
  open: true,
  openToFirm: true,
  held: false,
  ...over,
})
const closed = (id: string, held = false) =>
  card(id, {
    open: false,
    openToFirm: false,
    held,
    action: { label: 'Voir le fonds', href: `/fonds/${id}`, primary: false },
  })
const names = (host: HTMLElement) =>
  [...host.querySelectorAll('.iv-fund__name')].map((n) => n.textContent)
const button = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))
const type = (host: HTMLElement, value: string) => {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')
  if (!input) throw new Error('no search')
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('PAR-40', () => {
  it('shows the open funds, then every closed one, four first and the rest on demand', () => {
    const shut = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id, i) => closed(id, i === 0))
    const host = show(
      <FundCatalogue open={[card('o1')]} closed={shut} initial="open" locale="fr" />,
    )
    expect(names(host)).toEqual(['Fonds o1'])
    act(() => button(host, 'Afficher tous les fonds')?.click())
    expect(names(host)).toEqual(['Fonds c1', 'Fonds c2', 'Fonds c3', 'Fonds c4'])
    act(() => button(host, 'Afficher les 1 autres')?.click())
    expect(names(host).length).toBe(5)
  })

  it('says when the agreement opens no open fund (state 2)', () => {
    const host = show(
      <FundCatalogue
        open={[card('o1', { openToFirm: false })]}
        closed={[]}
        initial="open"
        locale="fr"
      />,
    )
    expect(host.textContent?.includes('Aucun fonds ouvert n’est prévu par votre convention')).toBe(
      true,
    )
    expect(names(host)).toEqual([])
  })

  it('says when the search finds no open fund, and searches every fund from there (state 3)', () => {
    const host = show(
      <FundCatalogue
        open={[card('o1')]}
        closed={[closed('patrimoine')]}
        initial="open"
        locale="fr"
      />,
    )
    type(host, 'Patrimoine')
    expect(host.textContent?.includes('Aucun fonds ouvert ne correspond à « Patrimoine »')).toBe(
      true,
    )
    act(() => button(host, 'Chercher dans tous les fonds')?.click())
    expect(names(host)).toEqual(['Fonds patrimoine'])
  })

  it('on a phone, shortens the view and puts the type behind a button (states 4 and 5)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      const host = show(
        <FundCatalogue
          open={[card('o1'), card('o2', { kinds: ['ELTIF'] })]}
          closed={[]}
          initial="open"
          locale="fr"
        />,
      )
      const radios = [...host.querySelectorAll('[role="radio"]')].map((r) => r.textContent)
      expect(radios).toEqual(['Ouverts', 'Tous les fonds'])
      expect(host.querySelector('select')).toBe(null)
      const filter = host.querySelector<HTMLButtonElement>('button[aria-label="Type de fonds"]')
      act(() => filter?.click())
      const eltif = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
        (b) => b.textContent === 'ELTIF',
      )
      act(() => eltif?.click())
      expect(names(host)).toEqual(['Fonds o2'])
      expect(host.querySelector('[role="menu"]')).toBe(null)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('finds an FCPR approved as an ELTIF under both types, once in each (D2 v169 PAR-40-formes)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      const both = card('o3', { kinds: ['FCPR', 'ELTIF'] })
      const host = show(
        <FundCatalogue
          open={[card('o1'), card('o2', { kinds: ['ELTIF'] }), both]}
          closed={[]}
          initial="open"
          locale="fr"
        />,
      )
      const choose = (type: string) => {
        act(() =>
          host.querySelector<HTMLButtonElement>('button[aria-label^="Type de fonds"]')?.click(),
        )
        const item = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
          (b) => b.textContent === type,
        )
        act(() => item?.click())
      }
      expect(names(host)).toEqual(['Fonds o1', 'Fonds o2', 'Fonds o3'])
      choose('FCPR')
      expect(names(host)).toEqual(['Fonds o1', 'Fonds o3'])
      choose('ELTIF')
      expect(names(host)).toEqual(['Fonds o2', 'Fonds o3'])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

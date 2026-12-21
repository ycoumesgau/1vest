// INV-20's and INV-21's figures (D1 `Portefeuille`, `PortefeuilleDetail`, `Position`;
// foundations 4.4), in a DOM (happy-dom): the portfolio opened in the view the account keeps,
// « Vue simple » or « Vue détaillée », the switch kept on the account (INV-103 « Portefeuille »),
// and a position in the view kept, with no switch, as D1 `Position` draws it.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const saveSetting = vi.hoisted(() => vi.fn())
vi.mock('@/app/(espace)/profil/securite/actions', () => ({ saveSetting }))
// The investor's lexicon, by a test: none by default (the terms plain).
const lexicon = vi.hoisted(() => ({
  current: null as null | { entry: (slug: string) => unknown; open: (slug?: string) => void },
}))
vi.mock('./lexicon', () => ({ useLexicon: () => lexicon.current }))
const { Figures } = await import('./portfolio')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  saveSetting.mockReset()
  lexicon.current = null
  document.body.innerHTML = ''
})

// Foundations 4.4's worked example: 100,000 € paid in, 30,000 € received, units worth 105,000 €.
const perf = (over: { detailed: boolean; single?: boolean }) => ({
  title: 'Vos chiffres',
  navDate: '13/11/2026',
  figures: {
    value: 105_000,
    paid: 100_000,
    distributed: 30_000,
    gain: 35_000,
    dpi: 0.3,
    rvpi: 1.05,
    multiple: 1.35,
    rate: 'too-recent' as const,
  },
  subs: {
    value: 'aux dernières valeurs de part, du 30/06/2026 au 13/11/2026',
    paid: 'frais d’entrée compris, depuis le 15/05/2017',
    distributed: 'selon les rapports au 30/06/2026',
  },
  notes: {},
  ...over,
})
const mount = (p: ReturnType<typeof perf>) => {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(<Figures perf={p} locale="fr" />))
}
const plain = (s: string | null | undefined) => s?.replace(/[  ]/g, ' ').trim()
const items = () =>
  [...document.querySelectorAll('.iv-perf__item')].map((i) => [
    plain(i.querySelector('dt')?.textContent),
    plain(i.querySelector('.iv-perf__value')?.textContent),
    plain(i.querySelector('.iv-perf__sub')?.textContent) ?? null,
  ])
const radio = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (b) => b.textContent === name,
  )

describe('a portfolio’s or a position’s figures, in two views', () => {
  it('opens detailed as the account keeps it: the worked example, each amount with its line', () => {
    mount(perf({ detailed: true }))
    expect(radio('Vue détaillée')?.getAttribute('aria-checked')).toBe('true')
    // D1 v290: the simple view's figures under the detailed names, plus DPI and RVPI.
    expect(items().slice(0, 7)).toEqual([
      [
        'Valeur restante',
        '105 000,00 €',
        'aux dernières valeurs de part, du 30/06/2026 au 13/11/2026',
      ],
      ['Versé', '100 000,00 €', 'frais d’entrée compris, depuis le 15/05/2017'],
      ['Distribué', '30 000,00 €', 'selon les rapports au 30/06/2026'],
      ['Gain', '+ 35 000,00 €', 'valeur restante plus distribué, moins versé'],
      ['TVPI', '1,35x', null],
      ['DPI', '0,30x', null],
      ['RVPI', '1,05x', null],
    ])
    expect(items()[7]?.[0]).toBe('Rendement annuel net')
  })

  it('switches to simple at once, and the account keeps it', async () => {
    saveSetting.mockResolvedValue({ ok: true })
    mount(perf({ detailed: true }))
    await act(async () => radio('Vue simple')?.click())
    expect(saveSetting).toHaveBeenCalledWith({ detailedPortfolio: false })
    expect(radio('Vue simple')?.getAttribute('aria-checked')).toBe('true')
    const shown = items()
    expect(shown.some(([label, value]) => label === 'Multiple' && value === '1,35x')).toBe(true)
    expect(shown.some(([label]) => label === 'DPI')).toBe(false)
  })

  it('keeps the view switched on screen when the account refuses or fails to keep it', async () => {
    for (const fails of [
      () => saveSetting.mockResolvedValue({ ok: false }),
      () => saveSetting.mockRejectedValue(new Error('down')),
    ]) {
      fails()
      mount(perf({ detailed: true }))
      await act(async () => radio('Vue simple')?.click())
      expect(radio('Vue simple')?.getAttribute('aria-checked')).toBe('true')
      expect(items().some(([label]) => label === 'Multiple')).toBe(true)
      act(() => root?.unmount())
    }
  })

  it('opens simple when the account has not chosen detailed', () => {
    mount(perf({ detailed: false }))
    expect(radio('Vue simple')?.getAttribute('aria-checked')).toBe('true')
    expect(saveSetting).not.toHaveBeenCalled()
  })

  it('a position’s page: the view the account keeps, with no switch', () => {
    mount(perf({ detailed: true, single: true }))
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(items().some(([label]) => label === 'DPI')).toBe(true)
    act(() => root?.unmount())
    mount(perf({ detailed: false, single: true }))
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(items().some(([label]) => label === 'Multiple')).toBe(true)
  })

  it('the acronyms’ helps carry the example of the foundations; TVPI opens the multiple', () => {
    const open = vi.fn()
    const entries: Record<string, { short: string }> = {
      dpi: { short: 'Le DPI du lexique.' },
      rvpi: { short: 'Le RVPI du lexique.' },
      multiple: { short: 'Le multiple du lexique.' },
    }
    lexicon.current = { entry: (slug) => entries[slug], open }
    mount(perf({ detailed: true }))
    const help = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('.iv-perf__item dt button')].find((b) =>
        b.textContent?.includes(label),
      )
    act(() => help('DPI')?.click())
    const text = plain(document.body.textContent) ?? ''
    expect(text.includes('Exemple : 30 000 € reçus pour 100 000 € versés, soit 0,30x.')).toBe(true)
    expect(text.includes('Le DPI du lexique.')).toBe(false)
    const tvpi = help('TVPI')
    act(() => tvpi?.click())
    const see = [...document.querySelectorAll('button')].filter(
      (b) => b.textContent === 'Voir le lexique' && tvpi?.closest('dt')?.contains(b),
    )
    act(() => see.at(-1)?.click())
    expect(open.mock.calls.at(-1)).toEqual(['multiple'])
  })
})

// @vitest-environment happy-dom
// PAR-25 (D2 v133): a position all of whose units she bought alone carries « Souscrite en
// direct » and the footnote that no action is offered there; a position mixing hers and the
// firm's keeps the firm's line, unmarked; the firm's own, unmarked.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const positions = vi.hoisted(() => vi.fn())
const calendar = vi.hoisted(() =>
  vi.fn(async (_query: Record<string, string>) => ({
    items: [] as unknown[],
    next: null as string | null,
  })),
)
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (_path: string, init: { query: Record<string, string> }) => ({
    status: 200,
    json: async () => calendar(init.query),
  }),
}))
// PAR-21's terms of a class, by a test: none by default (« Préparer un rachat » not offered).
const terms = vi.hoisted(() =>
  vi.fn(async (_holder: string, _shareClass: string): Promise<unknown> => null),
)
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ terms, list: async () => [], detail: async () => null }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/clients/h-albane/portefeuille',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
// Her referent adviser, set by a test (`Holder.referentAdviserId`).
let referent: string | null = 'u-nadia'
vi.mock('../../../../../lib/client', () => ({
  clientRecord: async () => ({
    holder: {
      id: 'h-albane',
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Albane', lastName: 'Ravier' },
      organisation: null,
      referentAdviserId: referent,
    },
    file: null,
    subscriptions: [],
    direct: [],
  }),
}))
vi.mock('../../../../../lib/core', () => ({ partner: { positions } }))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({ locale: 'fr', me: { user: { id: 'u-julien' } } }),
}))

const { ClientPortfolioTab } = await import('../../../../../components/client-tab/portefeuille')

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

const figures = (paidIn: number, value: number) => ({
  invested: paidIn,
  entryFees: 0,
  paidIn,
  distributed: 0,
  redeemed: 0,
  value,
  gain: value - paidIn,
  multiple: value / paidIn,
  dpi: 0,
  rvpi: value / paidIn,
  yearlyReturnBp: 410,
})
const position = (
  id: string,
  fund: string,
  units: number,
  direct: number | null,
  valueDate: string,
) => ({
  ...figures(1_000_000, 1_040_000),
  id,
  fund: { id: `f-${id}`, name: fund, shortName: null, status: 'closed' },
  shareClass: { id: `c-${id}`, code: 'A', isin: null, unitDecimals: 0 },
  unitsScaled: units,
  nav: { date: '2026-09-30', value: '104.00' },
  operations: [
    {
      id: `op-${id}`,
      type: 'subscription',
      unitsScaled: units,
      amount: 1_000_000,
      currency: 'EUR',
      valueDate,
      subscriptionId: null,
    },
  ],
  direct: direct === null ? null : { unitsScaled: direct, value: direct * 104_00 },
})
const ALONE = position('alone', 'Fonds Seule', 100, 100, '2021-07-15')
const MIXED = position('mixed', 'Fonds Mixte', 100, 40, '2022-03-01')
const FIRM = position('firm', 'Fonds Cabinet', 100, null, '2023-05-02')

async function render(list: unknown[]) {
  positions.mockResolvedValue({
    holderId: 'h-albane',
    totals: { ...figures(3_000_000, 3_120_000), currency: 'EUR', positions: 3, funds: 3 },
    positions: list,
  })
  const node = await ClientPortfolioTab({ id: 'h-albane' })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const BADGE = 'Souscrite en direct'
const FOOTNOTE = 'Aucune action sur une position souscrite en direct'
/** Every row or line naming the fund, and whether each carries the badge. */
const marked = (fund: string) =>
  [...document.querySelectorAll('tr, .iv-listitem')]
    .filter((el) => el.textContent?.includes(fund))
    .map((el) => el.textContent?.includes(BADGE))

describe('PAR-25, her positions (D2 v133)', () => {
  it('marks the position she bought alone, never a mixed one nor the firm’s', async () => {
    await render([ALONE, MIXED, FIRM])
    const alone = marked('Fonds Seule')
    expect(alone.length > 0 && alone.every(Boolean)).toBe(true)
    const mixed = marked('Fonds Mixte')
    expect(mixed.length > 0 && !mixed.some(Boolean)).toBe(true)
    const firm = marked('Fonds Cabinet')
    expect(firm.length > 0 && !firm.some(Boolean)).toBe(true)
    expect(document.body.textContent?.includes(FOOTNOTE)).toBe(true)
  })

  it('offers « Préparer un rachat » on the firm’s units only, where the terms are open', async () => {
    terms.mockImplementation(async (_holder: string, shareClass: string) =>
      shareClass === 'c-firm'
        ? { open: true, nav: { date: '2026-11-13', value: '104.00' }, availableScaled: 100 }
        : { open: false, nav: { date: '2026-11-13', value: '104.00' }, availableScaled: 60 },
    )
    await render([ALONE, MIXED, FIRM])
    terms.mockReset()
    terms.mockImplementation(async () => null)
    const links = [...document.querySelectorAll('a')].filter((a) =>
      a.getAttribute('href')?.includes('/rachat?part='),
    )
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/clients/h-albane/rachat?part=c-firm',
    ])
  })

  it('offers no « Préparer un rachat » with no unit free, nor before a first unit value', async () => {
    terms.mockImplementation(async (_holder: string, shareClass: string) =>
      shareClass === 'c-firm'
        ? { open: true, nav: { date: '2026-11-13', value: '104.00' }, availableScaled: 0 }
        : { open: true, nav: null, availableScaled: 60 },
    )
    await render([MIXED, FIRM])
    terms.mockReset()
    terms.mockImplementation(async () => null)
    const links = [...document.querySelectorAll('a')].filter((a) =>
      a.getAttribute('href')?.includes('/rachat?part='),
    )
    expect(links.length).toBe(0)
  })

  it('asks no terms for a position she bought alone', async () => {
    await render([ALONE])
    expect(terms.mock.calls.some(([, c]) => c === 'c-alone')).toBe(false)
  })

  it('counts redemptions received in « Distribué », on the line, the total and the figures (foundations 4.4)', async () => {
    const paid = { distributed: 200_000, redeemed: 100_000 }
    positions.mockResolvedValue({
      holderId: 'h-albane',
      totals: {
        ...figures(1_000_000, 1_040_000),
        ...paid,
        currency: 'EUR',
        positions: 1,
        funds: 1,
      },
      positions: [{ ...FIRM, ...paid }],
    })
    const node = await ClientPortfolioTab({ id: 'h-albane', detailed: true })
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(node))
    const text = (el: Element | null | undefined) =>
      el?.textContent?.replace(/[\u00a0\u202f]/g, ' ')
    const rows = [...document.querySelectorAll('tr')].map(text)
    // The detailed table, below the first: its line and its total.
    const line = rows.filter((r) => r?.includes('Fonds Cabinet')).at(-1)
    const total = rows.filter((r) => r?.includes('Total')).at(-1)
    expect(line?.includes('3 000,00 €')).toBe(true)
    expect(total?.includes('3 000,00 €')).toBe(true)
    const figure = [...document.querySelectorAll('.iv-perf__item')].find(
      // D2 `PAR-25-etats`: the detailed view keeps the simple view's names.
      (i) => text(i.querySelector('dt'))?.startsWith('Distributions') === true,
    )
    expect(text(figure?.querySelector('.iv-perf__value'))?.includes('3 000,00 €')).toBe(true)
  })

  it('names every NAV date under the value and in the note when the funds are valued on several days', async () => {
    await render([FIRM, { ...MIXED, nav: { date: '2026-06-30', value: '104.00' } }])
    const text = document.body.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? ''
    expect(text.includes('aux dernières valeurs de part, du 30/06/2026 au 30/09/2026')).toBe(true)
    expect(
      text.includes(
        'calculés avec la dernière valeur de la part de chaque fonds, datée du 30/06/2026 au 30/09/2026.',
      ),
    ).toBe(true)
    expect(text.includes('calculés avec la valeur liquidative du')).toBe(false)
    // One day only: the kit's own words.
    act(() => root?.unmount())
    await render([FIRM])
    expect(document.body.textContent?.includes('calculés avec la valeur liquidative du')).toBe(true)
  })

  it('says nothing of direct orders when no position is hers alone', async () => {
    await render([MIXED, FIRM])
    expect(document.body.textContent?.includes(BADGE)).toBe(false)
    expect(document.body.textContent?.includes(FOOTNOTE)).toBe(false)
  })
})

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const dated = (key: string, days: number, adviser: string) => ({
  key,
  kind: 'distribution',
  date: soon(days),
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: 'h-albane', name: 'Albane Ravier', gender: 'female' },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine N°10', shortName: 'CIP 10' },
  amount: 155_000,
  currency: 'EUR',
  perUnit: '50.000000',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: { id: adviser, name: 'Nadia Ferrand' },
  restricted: false,
})

describe('PAR-25, « Prochaines échéances » (D2 v153 `PAR-25`)', () => {
  it('hers over the firm, without her name on each line, and the agenda filtered on her', async () => {
    referent = 'u-nadia'
    calendar.mockResolvedValueOnce({ items: [dated('a', 3, 'u-nadia')], next: null })
    await render([FIRM])
    expect(calendar.mock.calls.at(-1)?.[0]).toMatchObject({ scope: 'all', holderId: 'h-albane' })
    const block = document.querySelector('.iv-nextevents')
    expect(block?.querySelector('ul.iv-events')?.getAttribute('aria-label')).toBe(
      'Prochaines échéances d’Albane Ravier',
    )
    expect(block?.querySelector('.iv-event__meta')?.textContent?.includes('Albane')).toBe(false)
    const link = block?.querySelector('.iv-nextevents__head > a')
    expect(link?.getAttribute('href')).toBe('/agenda?perimetre=cabinet&client=h-albane')
    expect(link?.textContent?.includes('Voir l’agenda')).toBe(true)
  })

  it("keeps the adviser's own scope when they are her referent, with no date too", async () => {
    referent = 'u-julien'
    calendar.mockResolvedValueOnce({ items: [], next: null })
    await render([FIRM])
    expect(document.querySelector('.iv-nextevents__head > a')?.getAttribute('href')).toBe(
      '/agenda?client=h-albane',
    )
  })

  it('opens the agenda over the firm when she has no referent adviser', async () => {
    referent = null
    calendar.mockResolvedValueOnce({ items: [dated('a', 3, 'u-julien')], next: null })
    await render([FIRM])
    expect(document.querySelector('.iv-nextevents__head > a')?.getAttribute('href')).toBe(
      '/agenda?perimetre=cabinet&client=h-albane',
    )
  })
})

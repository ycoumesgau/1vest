// INV-20 and INV-21 as pages (happy-dom): each opens its figures in the view the account keeps
// (`detailedPortfolio`, INV-103 « Portefeuille »; foundations 4.4); the portfolio carries the
// switch, a position none (D1 `Position`). Once a redemption is paid, the sums received say so
// (D1 v272-v273, #739); « selon les rapports au … » dates the latest distribution counted. A
// position lists her redemption requests among its operations, five rows at most.

import type { RedemptionLine } from '@1vest/portal/redemptions/server'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@/lib/core'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/portefeuille',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
const read = vi.hoisted(() => ({
  preferences: null as null | { detailedPortfolio: boolean },
  positions: [] as unknown[],
  requests: [] as RedemptionLine[],
  /** INV-23 on the fund: the lines it lists. */
  onFund: null as null | { items: unknown[] },
  subscriptions: [] as unknown[],
  catalogue: [] as unknown[],
  /** What INV-21's action gives (#897): none, or the line of who reads without signing. */
  offered: null as unknown,
  /** His companies (D1 (suite) v64 4 c) and their books, by holder. */
  companies: [] as unknown[],
  books: {} as Record<string, unknown[]>,
  combined: null as null | { holders: string; positions: unknown[] },
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ list: async () => read.requests }),
}))
vi.mock('@/lib/core', () => ({
  BOOK_HOLDERS: 10,
  holderId: async () => 'h-1',
  api: {
    positions: async (h: string) => {
      const positions = h === 'h-1' ? read.positions : (read.books[h] ?? [])
      return { holderId: h, totals: positions[0], positions }
    },
    book: async (holders: string) =>
      read.combined && read.combined.holders === holders
        ? { totals: read.combined.positions[0], positions: read.combined.positions }
        : null,
    catalogue: async () => read.catalogue,
    subscriptions: async () => read.subscriptions,
    preferences: async () => read.preferences,
    fund: async () => null,
    operations: async () => read.onFund,
  },
}))
vi.mock('@/lib/company-file-read', () => ({ readMyCompanies: async () => read.companies }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/app/(espace)/profil/securite/actions', () => ({ saveSetting: vi.fn() }))
vi.mock('@/components/lexicon', () => ({
  useLexicon: () => null,
  Term: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('@/components/portfolio-nav', () => ({ PortfolioNav: () => null }))
vi.mock('@/components/redeem-action', () => ({ redeemAction: async () => read.offered }))
vi.mock('@/components/position', async (load) => ({
  ...(await load<object>()),
  Distributions: () => null,
  NavChart: () => null,
}))

const { default: PortfolioPage } = await import('./page')
const { default: PositionPage } = await import('./[id]/page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.companies = []
  read.books = {}
  read.combined = null
})

const op = (type: 'subscription' | 'distribution' | 'redemption', valueDate: string) => ({
  id: `op-${type}-${valueDate}`,
  type,
  unitsScaled: type === 'distribution' ? 0 : 100,
  amount: 1_000_000,
  currency: 'EUR',
  navValue: '100.00',
  valueDate,
  subscriptionId: null,
})
const position = (operations: ReturnType<typeof op>[], redeemed = 1_000_000): Position => ({
  id: 'p-1',
  fund: {
    id: 'f-1',
    name: 'Fonds Exemple',
    shortName: 'FE',
    status: 'open',
    fundType: 'evergreen',
  },
  shareClass: { id: 'c-1', code: 'A', isin: null, unitDecimals: 0 },
  unitsScaled: 100,
  currency: 'EUR',
  nav: { date: '2026-11-13', value: '105.00' },
  figuresAt: '2026-11-13',
  distributedSinceNav: 0,
  valueOn: '2026-11-13',
  firstInvestedOn: '2024-01-15',
  navHistory: [{ date: '2026-11-13', value: '105.00' }],
  operations,
  invested: 9_700_000,
  entryFees: 300_000,
  paidIn: 10_000_000,
  distributed: 2_000_000,
  redeemed,
  value: 10_500_000,
  gain: 3_500_000,
  multiple: 1.35,
  dpi: 0.3,
  rvpi: 1.05,
  yearlyReturnBp: null,
})

async function render(page: Promise<ReactNode>) {
  const node = await page
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const plain = (s: string | null | undefined) => s?.replace(/[  ]/g, ' ').trim()
const labels = () =>
  [...document.querySelectorAll('.iv-perf__item dt')].map((dt) => plain(dt.textContent))
const checked = () =>
  document.querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null
const subs = (label: string) =>
  [
    ...([...document.querySelectorAll('.iv-perf__item')]
      .find((i) => plain(i.querySelector('dt')?.textContent) === label)
      ?.querySelectorAll('.iv-perf__sub') ?? []),
  ].map((e) => plain(e.textContent))
const notes = () =>
  [...document.querySelectorAll('.iv-perf__notes p')].map((p) => plain(p.textContent))

describe('INV-20 and INV-21 open in the view the account keeps', () => {
  it('the portfolio: detailed when kept, simple otherwise, with the switch', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.preferences = { detailedPortfolio: true }
    await render(PortfolioPage())
    expect(checked()).toBe('Vue détaillée')
    expect(labels().includes('DPI')).toBe(true)
    act(() => root?.unmount())
    for (const kept of [{ detailedPortfolio: false }, null]) {
      read.preferences = kept
      await render(PortfolioPage())
      expect(checked()).toBe('Vue simple')
      expect(labels().includes('Multiple')).toBe(true)
      act(() => root?.unmount())
    }
  })

  it('a position: the view kept, with no switch', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.preferences = { detailedPortfolio: true }
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(labels().includes('DPI')).toBe(true)
    act(() => root?.unmount())
    read.preferences = null
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    expect(document.querySelector('[role="radiogroup"]')).toBe(null)
    expect(labels().includes('Multiple')).toBe(true)
  })

  it('tells who reads without signing who holds the units, in place of the action (#897)', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.preferences = null
    read.offered = {
      action: null,
      viewer: { key: 'inv.pos.viewer.person', name: 'Camille Vasseur' },
    }
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    const line = plain(document.querySelector('.inv-pos-viewer')?.textContent)
    expect(line?.includes('Camille Vasseur')).toBe(true)
    act(() => root?.unmount())
    read.offered = null
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    expect(document.querySelector('.inv-pos-viewer')).toBe(null)
  })

  it('names the sums received once a redemption is paid, and dates the distributions counted', async () => {
    read.preferences = null
    const ops = [
      op('subscription', '2024-01-15'),
      op('distribution', '2026-06-30'),
      op('redemption', '2026-09-30'),
      op('distribution', '2026-11-20'),
    ]
    read.positions = [position(ops)]
    await render(PortfolioPage())
    expect(subs('Distributions et rachats reçus')).toEqual([
      'dont 10 000,00 € de rachats',
      // Every distribution up to today counts, one after the NAV's date too (4.4).
      'distributions selon les rapports au 20/11/2026',
    ])
    expect(subs('Gain')).toEqual([
      'valeur plus distributions et rachats reçus, moins montant versé',
    ])
    expect(
      notes().includes(
        'Les rachats versés comptent dans les sommes reçues, avec les distributions : le gain et le multiple les incluent.',
      ),
    ).toBe(true)
    // The detailed view keeps « Distribué », its lines and its own note.
    act(() =>
      (document.querySelectorAll('[role="radio"]')[1] as HTMLButtonElement | undefined)?.click(),
    )
    expect(subs('Distribué')).toEqual([
      'dont 10 000,00 € de rachats',
      'distributions selon les rapports au 20/11/2026',
    ])
    expect(
      notes().includes(
        'Les rachats versés comptent dans « Distribué » et dans le DPI, avec les distributions.',
      ),
    ).toBe(true)
    act(() => root?.unmount())
    // No redemption paid: « Distributions reçues », the reports' date alone, no note.
    read.positions = [position(ops, 0)]
    await render(PortfolioPage())
    expect(labels().includes('Distributions reçues')).toBe(true)
    expect(subs('Distributions reçues')).toEqual(['selon les rapports au 20/11/2026'])
    expect(subs('Gain')).toEqual(['valeur plus distributions, moins montant versé'])
    expect(notes().some((n) => n?.startsWith('Les rachats versés'))).toBe(false)
  })
})

const request = (over: Partial<RedemptionLine>): RedemptionLine => ({
  id: `r-${over.status}-${over.reference}`,
  reference: 'RACH-2026-00007',
  status: 'requested',
  kind: 'units',
  unitsScaled: 50,
  amount: null,
  currency: 'EUR',
  requestedAt: '2026-11-26T10:02:00.000Z',
  confirmedAt: '2026-11-27T17:42:00.000Z',
  cutOffDate: null,
  cancelledAt: null,
  shareClass: { id: 'c-1', code: 'A', unitDecimals: 0 },
  fund: { id: 'f-1', name: 'Fonds Exemple', shortName: 'FE' },
  preparedBy: { userId: 'u-1', name: 'Julien Abadie', firmId: 'o-1', firmName: 'Hélianthe' },
  estimatedScaled: null,
  operationId: null,
  executedAt: null,
  servedScaled: null,
  paidAmount: null,
  paymentBy: null,
  paidAt: null,
  ...over,
})
describe('INV-21 lists her redemption requests among its operations (D1 v272-v273, #739)', () => {
  it('each state as a row, the link to INV-26, the units and the amount it says', async () => {
    read.preferences = null
    read.positions = [position([op('subscription', '2024-01-15')], 0)]
    const executed = {
      unitsScaled: 50,
      servedScaled: 50,
      paidAmount: 800_600,
      executedAt: '2026-12-31T17:00:00.000Z',
    }
    read.requests = [
      request({ status: 'awaiting_confirmation', confirmedAt: null }),
      request({
        status: 'requested',
        kind: 'amount',
        unitsScaled: null,
        amount: 800_000,
        estimatedScaled: 51,
        preparedBy: null,
        reference: 'RACH-2026-00008',
      }),
      request({ status: 'executed', ...executed, paymentBy: '2099-01-31', reference: 'R-due' }),
      request({
        status: 'partly_executed',
        ...executed,
        servedScaled: 30,
        paidAmount: 480_360,
        paymentBy: '2099-01-31',
        reference: 'R-part',
      }),
      request({ status: 'executed', ...executed, paymentBy: '2020-01-31', reference: 'R-late' }),
      request({
        status: 'executed',
        ...executed,
        paymentBy: '2027-01-31',
        paidAt: '2027-01-22T09:00:00.000Z',
        reference: 'R-paid',
      }),
    ]
    // INV-23 on this fund lists the open requests and the ledger: N is its count, not INV-21's.
    read.onFund = { items: Array.from({ length: 6 }, (_, i) => ({ id: `l-${i}` })) }
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    const rows = [...document.querySelectorAll('.inv-wide-only tbody tr')]
    // Five rows at most, then the Opérations tab on this fund.
    expect(rows.length).toBe(5)
    const more = document.querySelector('a[href="/portefeuille/operations?fonds=f-1"]')
    expect(plain(more?.textContent)).toBe('Voir les 6 opérations de ce fonds')
    const cells = (tr: Element | undefined) =>
      [...(tr?.querySelectorAll('td') ?? [])].map((td) => plain(td.textContent))
    const byRef = (ref: string) =>
      rows.find((tr) => tr.textContent?.includes(ref)) as Element | undefined
    expect(cells(byRef('R-due')).slice(1)).toEqual([
      'Demande de rachatR-duePréparée par Julien Abadie',
      'Exécutée',
      '50',
      '8 006,00 €à verser au plus tard le 31/01/2099',
    ])
    expect(byRef('R-due')?.querySelector('.iv-badge--info') === null).toBe(false)
    expect(byRef('R-due')?.querySelector('a')?.getAttribute('href')).toBe(
      '/portefeuille/rachats/r-executed-R-due',
    )
    expect(cells(byRef('R-part')).slice(2)).toEqual([
      'Exécutée en partie',
      '30 sur 50',
      '4 803,60 €à verser au plus tard le 31/01/2099',
    ])
    expect(byRef('R-part')?.querySelector('.iv-badge--warning') === null).toBe(false)
    expect(cells(byRef('R-late')).slice(2)).toEqual([
      'Paiement en retard',
      '50',
      '8 006,00 €prévu au plus tard le 31/01/2020',
    ])
    expect(cells(byRef('R-paid')).slice(2)).toEqual([
      'Versée',
      '50',
      '8 006,00 €versé le 22/01/2027',
    ])
    expect(cells(byRef('RACH-2026-00008')).slice(1)).toEqual([
      'Demande de rachatRACH-2026-00008Demandée par vous',
      'Demande reçue',
      'Environ 51',
      '8 000,00 €demandés',
    ])
    // On a phone, the same rows as events: the amount asked, the units estimated under it.
    const phone = [...document.querySelectorAll('.inv-narrow-only .iv-event__amount')].map((e) =>
      plain(e.textContent),
    )
    expect(phone.includes('8 000,00 € demandésenviron 51 parts')).toBe(true)
    expect(phone.includes('4 803,60 €30 sur 50 parts, à verser au plus tard le 31/01/2099')).toBe(
      true,
    )
  })

  it('the states past the execution, and none beyond what she has: no link up to five rows', async () => {
    read.preferences = null
    read.positions = [
      position(
        [op('subscription', '2024-01-15'), { ...op('redemption', '2026-12-31'), id: 'op-r' }],
        0,
      ),
    ]
    read.requests = [
      request({
        status: 'executed',
        unitsScaled: 50,
        servedScaled: 50,
        paidAmount: 800_600,
        operationId: 'op-r',
        paymentBy: '2099-01-31',
        reference: 'R-exec',
      }),
      request({ status: 'not_executed', servedScaled: 0, reference: 'R-not' }),
      request({
        status: 'cancelled',
        cancelledAt: '2026-11-28T09:00:00.000Z',
        reference: 'R-cancel',
      }),
      // By amount, cancelled before its execution: no units, muted as its amount.
      request({
        status: 'cancelled',
        kind: 'amount',
        unitsScaled: null,
        amount: 800_000,
        cancelledAt: '2026-11-27T09:00:00.000Z',
        reference: 'R-cancel-amount',
      }),
      // Another class's request is not this position's.
      request({ shareClass: { id: 'c-2', code: 'B', unitDecimals: 0 }, reference: 'R-other' }),
    ]
    await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
    const rows = [...document.querySelectorAll('.inv-wide-only tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)),
    )
    // The executed request stands for its ledger line: one row, not two.
    expect(rows.map((r) => r[1])).toEqual([
      'Demande de rachatR-execPréparée par Julien Abadie',
      'Demande de rachatR-notPréparée par Julien Abadie',
      'Demande de rachatR-cancelAnnulée par vous le 28/11/2026',
      'Demande de rachatR-cancel-amountAnnulée par vous le 27/11/2026',
      'Souscription',
    ])
    expect(rows.find((r) => r[1]?.includes('R-not'))?.slice(2)).toEqual([
      'Non exécutée',
      '0 sur 50',
      '—',
    ])
    expect(rows.find((r) => r[1]?.includes('R-cancel'))?.slice(2)).toEqual(['Annulée', '50', '—'])
    expect(rows.find((r) => r[1]?.includes('R-cancel-amount'))?.slice(2)).toEqual([
      'Annulée',
      '—',
      '—',
    ])
    const amountRow = [...document.querySelectorAll('.inv-wide-only tbody tr')].find((tr) =>
      tr.textContent?.includes('R-cancel-amount'),
    )
    expect(
      [...(amountRow?.querySelectorAll('td') ?? [])][3]?.querySelector('.iv-muted') === null,
    ).toBe(false)
    // Five rows exactly: all shown, no link.
    expect(rows.length).toBe(5)
    expect(document.querySelector('a[href^="/portefeuille/operations?fonds="]')).toBe(null)
  })

  it('a draft with no amount yet says so in its banner, never « , part A » (8 December)', async () => {
    read.preferences = null
    read.requests = []
    read.positions = [position([op('subscription', '2024-01-15')], 0)]
    const draft = {
      id: 's-1',
      fundId: 'f-1',
      shareClassId: 'c-1',
      status: 'draft',
      amount: null,
      signedAt: null,
      createdAt: '2026-12-02T13:00:00.000Z',
    }
    const banner = () =>
      [...document.querySelectorAll('.iv-banner')]
        .map((b) => b.textContent ?? '')
        .find((b) => b.includes('en cours')) ?? ''
    try {
      // Its class chosen: the class, the amount still to enter.
      read.subscriptions = [draft]
      read.catalogue = [{ id: 'f-1', shareClasses: [{ id: 'c-1', code: 'A' }] }]
      await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
      expect(banner().includes('Montant à saisir, part A.')).toBe(true)
      // Neither yet: both to choose.
      read.subscriptions = [{ ...draft, shareClassId: null }]
      read.catalogue = []
      await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
      expect(banner().includes('Part et montant à choisir.')).toBe(true)
      expect(/(^|[^\d]), (part|class)/i.test(banner())).toBe(false)
      // An amount, no class yet: the amount alone, never « 10 000 €, . ».
      read.subscriptions = [{ ...draft, shareClassId: null, amount: 1_000_000 }]
      await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
      expect(/10\s000(,00)?\s€\. Elle ne compte pas/.test(banner())).toBe(true)
      expect(banner().includes(', .')).toBe(false)
    } finally {
      read.subscriptions = []
      read.catalogue = []
    }
  })

  it('an order signed late at night is dated by its Paris day on the phone', async () => {
    read.preferences = null
    read.requests = []
    read.positions = [position([op('subscription', '2024-01-15')], 0)]
    // 00:30 in Paris on 28 November.
    read.subscriptions = [
      {
        id: 's-1',
        fundId: 'f-1',
        shareClassId: 'c-1',
        status: 'awaiting_investor',
        amount: 1_000_000,
        signedAt: '2026-11-27T23:30:00.000Z',
        createdAt: '2026-11-20T10:00:00.000Z',
      },
    ]
    try {
      await render(PositionPage({ params: Promise.resolve({ id: 'p-1' }) }))
      const dates = [...document.querySelectorAll('.inv-narrow-only time.iv-event__date')].map(
        (e) => e.getAttribute('datetime'),
      )
      expect(dates).toEqual(['2026-11-28', '2024-01-15'])
    } finally {
      read.subscriptions = []
    }
  })
})

describe('« Titulaire » on Portefeuille (D1 (suite) v64 4 c)', () => {
  const company = {
    holderId: 'h-co',
    name: 'Rouvière Participations SAS',
    approvedAt: '2026-12-17T09:00:00Z',
    powersAcceptedAt: '2026-12-17T09:00:00Z',
  }
  const theirs = { ...position([op('subscription', '2025-01-15')]), id: 'p-co' }
  const radios = () =>
    [...document.querySelectorAll('.inv-holder-filter [role="radio"]')].map((r) =>
      plain(r.textContent),
    )
  const fundLinks = () =>
    [...document.querySelectorAll('a[href^="/portefeuille/p-"]')].map((a) => a.getAttribute('href'))

  it('reads his book and his company’s as one under « Tout », each company line « Au nom de … »', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.companies = [company]
    read.books = { 'h-co': [theirs] }
    read.combined = {
      holders: 'h-1,h-co',
      positions: [...read.positions, { ...theirs, holderId: 'h-co' }],
    }
    await render(PortfolioPage({ searchParams: Promise.resolve({}) }))
    expect(radios()).toEqual(['Tout', 'En votre nom', 'Rouvière Participations SAS'])
    expect(document.body.textContent?.includes('Au nom de Rouvière Participations SAS')).toBe(true)
    // His own line opens its detail; the company's does not (INV-21 is his units').
    expect(fundLinks()).toEqual(['/portefeuille/p-1'])
  })

  it('shows his own book, or the company’s alone, as chosen', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.companies = [company]
    read.books = { 'h-co': [theirs] }
    read.combined = null
    await render(PortfolioPage({ searchParams: Promise.resolve({ titulaire: 'mine' }) }))
    expect(document.body.textContent?.includes('Au nom de')).toBe(false)
    expect(fundLinks()).toEqual(['/portefeuille/p-1'])
    act(() => root?.unmount())
    await render(PortfolioPage({ searchParams: Promise.resolve({ titulaire: 'h-co' }) }))
    expect(document.body.textContent?.includes('Au nom de Rouvière Participations SAS')).toBe(true)
    expect(fundLinks()).toEqual([])
  })

  it('offers no more companies than one combined book reads, so « Tout » is all it offers', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    const ten = Array.from({ length: 10 }, (_, i) => ({
      ...company,
      holderId: `h-co${i}`,
      name: `Société ${i}`,
    }))
    read.companies = ten
    read.books = Object.fromEntries(ten.map((c) => [c.holderId, [theirs]]))
    const nine = ten.slice(0, 9).map((c) => c.holderId)
    read.combined = { holders: ['h-1', ...nine].join(','), positions: read.positions }
    await render(PortfolioPage({ searchParams: Promise.resolve({}) }))
    expect(radios()).toHaveLength(2 + 9)
    expect(radios().includes('Société 9')).toBe(false)
  })

  it('has no filter while no company of his holds units, nor before his powers', async () => {
    read.positions = [position([op('subscription', '2024-01-15')])]
    read.companies = [company]
    read.books = {}
    await render(PortfolioPage({ searchParams: Promise.resolve({}) }))
    expect(radios()).toEqual([])
    act(() => root?.unmount())
    read.companies = [{ ...company, approvedAt: null, powersAcceptedAt: null }]
    read.books = { 'h-co': [theirs] }
    await render(PortfolioPage({ searchParams: Promise.resolve({}) }))
    expect(radios()).toEqual([])
  })
})

// @vitest-environment happy-dom
// PAR-25 « Demandes de rachat » (D2 v180 `PAR-25-rachats`, #739): the requests the firm prepared,
// in progress first, five then « Voir les N demandes »; « Distributions et rachats reçus » once a
// redemption is paid, and the paid redemption among « Dernières opérations ».
import type { RedemptionDetail, RedemptionLine } from '@1vest/portal/redemptions/server'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const positions = vi.hoisted(() => vi.fn())
const read = vi.hoisted(() => ({
  lines: [] as RedemptionLine[],
  details: new Map<string, unknown>(),
}))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async () => ({ status: 200, json: async () => ({ items: [], next: null }) }),
}))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({
    terms: async () => null,
    list: async () => read.lines,
    detail: async (id: string) => read.details.get(id) ?? null,
  }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/clients/h-camille/portefeuille',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({
  // « scroll={false} »: the panel opens over the page, which keeps its place (D2 v182).
  default: ({
    href,
    children,
    scroll,
    ...rest
  }: {
    href: string
    children: ReactNode
    scroll?: boolean
  }) => (
    <a href={href} data-scroll={scroll === false ? 'kept' : undefined} {...rest}>
      {children}
    </a>
  ),
}))
const who = vi.hoisted(() => ({ type: 'person' }))
vi.mock('../../../../../lib/client', () => ({
  clientRecord: async () => ({
    holder: {
      id: 'h-camille',
      type: who.type,
      person:
        who.type === 'person'
          ? { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' }
          : null,
      organisation: who.type === 'person' ? null : { name: 'Vasseur Participations SAS' },
      referentAdviserId: 'u-julien',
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
  read.lines = []
  read.details = new Map()
})

const plain = (s: string | null | undefined) => (s ?? '').replace(/[  ]/g, ' ')
const op = (id: string, type: string, amount: number, valueDate: string, unpaid?: boolean) => ({
  id,
  type,
  unitsScaled: 50,
  amount,
  currency: 'EUR',
  valueDate,
  subscriptionId: null,
  ...(unpaid === undefined ? {} : { unpaid }),
})
const figures = (redeemed: number) => ({
  invested: 1_000_000,
  entryFees: 0,
  paidIn: 1_000_000,
  distributed: 0,
  redeemed,
  value: 900_000,
  gain: -100_000 + redeemed,
  multiple: 0.9,
  dpi: redeemed / 1_000_000,
  rvpi: 0.9,
  yearlyReturnBp: 100,
})
const position = (redeemed: number, operations: ReturnType<typeof op>[]) => ({
  ...figures(redeemed),
  id: 'p-vce',
  fund: {
    id: 'f-vce',
    name: '1vest Capital Europe 3',
    shortName: 'VCE 3',
    status: 'open',
  },
  shareClass: { id: 'c-a', code: 'A', isin: null, unitDecimals: 0 },
  unitsScaled: 100,
  nav: { date: '2026-11-13', value: '158.51' },
  operations,
  direct: null,
})

async function render(
  redeemed = 0,
  operations = [op('o-sub', 'subscription', 1_000_000, '2026-01-15')],
  detailed = false,
  more: ReturnType<typeof position>[] = [],
  type = 'person',
) {
  who.type = type
  positions.mockResolvedValue({
    holderId: 'h-camille',
    totals: { ...figures(redeemed), currency: 'EUR', positions: 1 + more.length, funds: 1 },
    positions: [position(redeemed, operations), ...more],
  })
  const node = await ClientPortfolioTab({ id: 'h-camille', detailed })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

const line = (over: Partial<RedemptionLine>): RedemptionLine => ({
  id: `r-${over.reference ?? over.status}`,
  reference: 'RACH-2026-00007',
  status: 'requested',
  kind: 'units',
  unitsScaled: 50,
  amount: null,
  currency: 'EUR',
  requestedAt: '2026-11-26T10:02:00.000Z',
  confirmedAt: '2026-11-27T17:42:00.000Z',
  cutOffDate: '2026-12-31',
  cancelledAt: null,
  shareClass: { id: 'c-a', code: 'A', unitDecimals: 0 },
  fund: { id: 'f-vce', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  preparedBy: { userId: 'u-julien', name: 'Julien Abadie', firmId: 'o-1', firmName: 'Hélianthe' },
  estimatedScaled: null,
  operationId: null,
  executedAt: null,
  servedScaled: null,
  paidAmount: null,
  paymentBy: null,
  paidAt: null,
  ...over,
})
const detail = (id: string, over: Partial<RedemptionDetail>) =>
  [id, { id, updatedAt: '2026-12-01T09:12:00.000Z', outcome: null, ...over }] as const
const executed = {
  executedAt: '2027-01-02T10:00:00.000Z',
  servedScaled: 50,
  paidAmount: 792_550,
  unitsScaled: 50,
}

describe('PAR-25 « Demandes de rachat » (D2 v180)', () => {
  it('each state, its badge and its sentence; in progress first; links to its card', async () => {
    read.lines = [
      // Newest first, as `core` lists them.
      line({ status: 'cancelled', reference: 'R-cancel', cancelledAt: '2026-11-25T09:00:00.000Z' }),
      line({
        status: 'draft',
        reference: null,
        kind: 'amount',
        unitsScaled: null,
        amount: 800_000,
      }),
      line({
        status: 'executed',
        reference: 'R-paid',
        ...executed,
        paidAt: '2027-01-22T09:00:00.000Z',
      }),
      line({ status: 'executed', reference: 'R-exec', ...executed }),
      line({
        status: 'awaiting_confirmation',
        reference: 'R-wait',
        confirmedAt: null,
        cutOffDate: null,
      }),
      line({ status: 'centralised', reference: 'R-cent' }),
      line({ status: 'requested', reference: 'R-conf' }),
      // A draft the firm withdrew: gone.
      line({ status: 'cancelled', reference: null }),
    ]
    read.details = new Map([
      detail('r-draft', { dates: { lastDay: '', centralisation: '', cutOffAt: '' } }),
      detail('r-R-wait', {
        dates: { lastDay: '2026-11-30', centralisation: '2026-12-31', cutOffAt: '' },
      }),
    ])
    await render()
    const rows = [...document.querySelectorAll('.par-rq__wide tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)),
    )
    expect(rows.map((r) => r.slice(1, 5))).toEqual([
      [
        // A draft is numbered when it is sent (D2 v182).
        'Pas encore envoyée',
        '8 000,00 €',
        'Brouillon',
        'Préparée par Julien Abadie le 01/12/2026, pas encore envoyée à la cliente',
      ],
      [
        'R-exec',
        '50 parts',
        'Exécutée',
        'Exécutée le 02/01/2027 : 50 parts, 7 925,50 € · paiement en cours',
      ],
      [
        'R-wait',
        '50 parts',
        'En attente du client',
        'Envoyée le 26/11/2026 · à confirmer d’ici le 30/11/2026 pour la centralisation du 31/12/2026',
      ],
      [
        'R-cent',
        '50 parts',
        'Centralisée',
        'Centralisée le 31/12/2026 · montant connu à la valeur liquidative qui suit',
      ],
      [
        'R-conf',
        '50 parts',
        'Confirmée',
        'Confirmée par la cliente le 27/11/2026 · centralisation le 31/12/2026 à 17 h',
      ],
      [
        'R-cancel',
        '50 parts',
        'Annulée par la cliente',
        'Annulée le 25/11/2026, avant la centralisation',
      ],
      [
        'R-paid',
        '50 parts',
        'Exécutée',
        'Exécutée le 02/01/2027 : 50 parts, 7 925,50 € · versés le 22/01/2027',
      ],
    ])
    expect(rows[0]?.[0]).toBe('1vest Capital Europe 3, part A')
    // The badges' kinds.
    const tones = [...document.querySelectorAll('.par-rq__wide tbody tr .iv-badge')].map(
      (b) => b.className,
    )
    expect(tones).toEqual([
      'iv-badge iv-badge--plain',
      'iv-badge iv-badge--success',
      'iv-badge iv-badge--warning',
      'iv-badge iv-badge--info',
      'iv-badge iv-badge--info',
      'iv-badge iv-badge--plain',
      'iv-badge iv-badge--success',
    ])
    // A request leads to its card on the record while in progress; once ended, to its panel
    // over the tab, which keeps its place (D2 v182 `PAR-21-rachat-fin`).
    const links = [...document.querySelectorAll('.par-rq__wide a.iv-rowlink')].map((a) => [
      plain(a.textContent),
      a.getAttribute('href'),
      a.getAttribute('data-scroll'),
    ])
    expect(links).toEqual([
      ['Pas encore envoyée', '/clients/h-camille#rachat-r-draft', null],
      ['R-exec', '?rachat=r-R-exec', 'kept'],
      ['R-wait', '/clients/h-camille#rachat-r-R-wait', null],
      ['R-cent', '/clients/h-camille#rachat-r-R-cent', null],
      ['R-conf', '/clients/h-camille#rachat-r-R-conf', null],
      ['R-cancel', '?rachat=r-R-cancel', 'kept'],
      ['R-paid', '?rachat=r-R-paid', 'kept'],
    ])
    // Each row has its chevron; on a phone the whole line is the link, the draft's meta reads
    // « Pas encore envoyée » in place of its reference.
    expect(document.querySelectorAll('.par-rq__wide tbody tr .iv-i').length).toBe(7)
    const items = [...document.querySelectorAll('.par-rq__narrow a.par-rq__item')]
    expect(items.map((a) => a.getAttribute('href'))).toEqual(links.map((l) => l[1]))
    expect(plain(items[0]?.querySelector('.iv-listitem__meta')?.textContent)).toBe(
      'Pas encore envoyée',
    )
    // On a phone, the short name and what was asked, then its reference.
    const phone = [...document.querySelectorAll('.par-rq__narrow .iv-listitem__title')].map((e) =>
      plain(e.textContent),
    )
    expect(phone[0]).toBe('VCE 3, part A · 8 000,00 €')
    expect(phone[2]).toBe('VCE 3, part A · 50 parts')
    // Seven: five shown, then the button with the total.
    const more = document.querySelector('.par-more-rows__toggle') as HTMLButtonElement
    expect([plain(more?.textContent), more?.getAttribute('aria-expanded')]).toEqual([
      'Voir les 7 demandes',
      'false',
    ])
    act(() => more.click())
    expect([plain(more.textContent), more.getAttribute('aria-expanded')]).toEqual([
      'Voir moins',
      'true',
    ])
    expect(document.querySelector('.par-more-rows')?.hasAttribute('data-open')).toBe(true)
  })

  it('served in part or not at all: the cap when it is why, nothing when the units held were', async () => {
    read.lines = [
      line({
        status: 'partly_executed',
        reference: 'R-part',
        ...executed,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({
        status: 'not_executed',
        reference: 'R-not',
        ...executed,
        servedScaled: 0,
        paidAmount: null,
      }),
      line({
        status: 'partly_executed',
        reference: 'R-part-held',
        ...executed,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({
        status: 'partly_executed',
        reference: 'R-part-amount',
        ...executed,
        kind: 'amount',
        amount: 800_000,
        unitsScaled: null,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({
        status: 'partly_executed',
        reference: 'R-part-amount-held',
        ...executed,
        kind: 'amount',
        amount: 800_000,
        unitsScaled: null,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({
        status: 'not_executed',
        reference: 'R-held',
        ...executed,
        servedScaled: 0,
        paidAmount: null,
      }),
    ]
    read.details = new Map([
      detail('r-R-part', { outcome: { reason: 'cap', capRatioBp: 8000, capReason: null } }),
      detail('r-R-not', { outcome: { reason: 'cap', capRatioBp: 0, capReason: null } }),
      detail('r-R-held', { outcome: { reason: 'units_held', capRatioBp: null, capReason: null } }),
      detail('r-R-part-held', {
        outcome: { reason: 'units_held', capRatioBp: null, capReason: null },
      }),
      detail('r-R-part-amount', { outcome: { reason: 'cap', capRatioBp: 8000, capReason: null } }),
      detail('r-R-part-amount-held', {
        outcome: { reason: 'units_held', capRatioBp: null, capReason: null },
      }),
    ])
    await render()
    const rows = [...document.querySelectorAll('.par-rq__wide tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)).slice(3, 5),
    )
    expect(rows).toEqual([
      [
        'Exécutée en partie',
        'Exécutée en partie le 02/01/2027 : 40 parts sur 50, 6 340,40 € · plafond de rachat du fonds',
      ],
      ['Exécutée en partie', 'Exécutée en partie le 02/01/2027 : 40 parts sur 50, 6 340,40 €'],
      [
        'Exécutée en partie',
        'Exécutée en partie le 02/01/2027 : 40 parts, 6 340,40 € · plafond de rachat du fonds',
      ],
      ['Exécutée en partie', 'Exécutée en partie le 02/01/2027 : 40 parts, 6 340,40 €'],
      [
        'Non exécutée',
        'Non exécutée le 02/01/2027 · plafond de rachat du fonds ; la cliente peut renouveler sa demande',
      ],
      ['Non exécutée', 'Non exécutée le 02/01/2027'],
    ])
    // Six rows: five shown, the sixth behind the button (tested above).
  })

  it('says no reason and no last day it could not read; « le représentant légal » for a company', async () => {
    read.lines = [
      line({
        status: 'partly_executed',
        reference: 'R-part',
        ...executed,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({
        status: 'partly_executed',
        reference: 'R-part-amount',
        ...executed,
        kind: 'amount',
        amount: 800_000,
        unitsScaled: null,
        servedScaled: 40,
        paidAmount: 634_040,
      }),
      line({ status: 'awaiting_confirmation', reference: 'R-wait', confirmedAt: null }),
      line({ status: 'cancelled', reference: 'R-cancel', cancelledAt: '2026-11-25T09:00:00.000Z' }),
    ]
    // No detail was read.
    await render(0, undefined, false, [], 'legal_entity')
    const rows = [...document.querySelectorAll('.par-rq__wide tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => plain(td.textContent)).slice(3, 5),
    )
    expect(rows).toEqual([
      ['Exécutée en partie', 'Exécutée en partie le 02/01/2027 : 40 parts sur 50, 6 340,40 €'],
      ['Exécutée en partie', 'Exécutée en partie le 02/01/2027 : 40 parts, 6 340,40 €'],
      ['En attente du client', 'Envoyée le 26/11/2026'],
      ['Annulée par le représentant légal', 'Annulée le 25/11/2026, avant la centralisation'],
    ])
  })

  it('five requests: all shown, no button; none: no block', async () => {
    read.lines = ['1', '2', '3', '4', '5'].map((n) => line({ reference: `R-${n}` }))
    await render()
    expect(document.querySelectorAll('.par-rq__wide tbody tr').length).toBe(5)
    expect(document.querySelector('.par-more-rows__toggle')).toBe(null)
    act(() => root?.unmount())
    read.lines = []
    await render()
    expect(document.body.textContent?.includes('Demandes de rachat')).toBe(false)
  })
})

describe('PAR-25 once a redemption is paid (D2 v180 6)', () => {
  it('« Distributions et rachats reçus », « dont … de rachats », the gain note, the paid redemption among the operations', async () => {
    await render(792_550, [
      op('o-sub', 'subscription', 1_000_000, '2026-01-15'),
      op('o-paid', 'redemption', 792_550, '2026-12-31', false),
      op('o-unpaid', 'redemption', 500_000, '2027-01-31', true),
    ])
    const item = [...document.querySelectorAll('.iv-perf__item')].find(
      (i) => plain(i.querySelector('dt')?.textContent) === 'Distributions et rachats reçus',
    )
    expect(plain(item?.querySelector('.iv-perf__sub')?.textContent)).toBe(
      'dont 7 925,50 € de rachats',
    )
    expect(
      plain(document.body.textContent).includes(
        'Gain ou perte : valeur, distributions et rachats reçus, moins les sommes versées',
      ),
    ).toBe(true)
    const ops = [...document.querySelectorAll('.par-portfolio__end .iv-listitem')].map((e) =>
      plain(e.textContent),
    )
    expect(
      ops.some((o) => o.includes('Rachat, le 31/12/2026VCE 3, part A · 50 parts7 925,50 €')),
    ).toBe(true)
    expect(ops.some((o) => o.includes('5 000,00 €'))).toBe(false)
  })

  it('the detailed view: the column says it, « dont » on the redeemed fund’s row only', async () => {
    // A second fund, never redeemed: no « dont » on its row.
    const oi = {
      ...position(0, []),
      id: 'p-oi',
      fund: {
        id: 'f-oi',
        name: 'Cap Innovation 2018',
        shortName: 'CI 2018',
        status: 'closed',
      },
      shareClass: { id: 'c-oi', code: 'A', isin: null, unitDecimals: 0 },
    }
    await render(792_550, [op('o-paid', 'redemption', 792_550, '2026-12-31', false)], true, [oi])
    expect(plain(document.body.textContent).includes('Cap Innovation 2018')).toBe(true)
    const heads = [...document.querySelectorAll('th')].map((th) => plain(th.textContent))
    expect(heads.includes('Distributions et rachats reçus')).toBe(true)
    const row = [...document.querySelectorAll('tr')]
      .map((tr) => plain(tr.textContent))
      .filter((r) => r.includes('de rachats'))
    expect(row.length).toBe(1)
    expect(row[0]?.includes('dont 7 925,50 € de rachats')).toBe(true)
  })

  it('a payment past its day reads D1’s mark (D2 v182 10 b)', async () => {
    read.lines = [
      line({ status: 'executed', reference: 'R-late', ...executed, paymentBy: '2026-01-31' }),
      line({ status: 'executed', reference: 'R-soon', ...executed, paymentBy: '2999-01-31' }),
    ]
    await render()
    const said = [...document.querySelectorAll('.par-rq__wide tbody tr')].map((tr) =>
      plain(tr.querySelectorAll('td')[4]?.textContent),
    )
    expect(said).toEqual([
      'Exécutée le 02/01/2027 : 50 parts, 7 925,50 €, prévu au plus tard le 31/01/2026',
      'Exécutée le 02/01/2027 : 50 parts, 7 925,50 € · paiement en cours',
    ])
  })

  it('an ended request’s panel keeps the detailed view under it (D2 v182)', async () => {
    read.lines = [line({ status: 'executed', reference: 'R-exec', ...executed })]
    await render(0, undefined, true)
    expect(document.querySelector('.par-rq__wide a.iv-rowlink')?.getAttribute('href')).toBe(
      '?vue=detaillee&rachat=r-R-exec',
    )
  })

  it('nothing redeemed: « Distributions reçues », no line under it, the usual gain note', async () => {
    await render(0)
    const labels = [...document.querySelectorAll('.iv-perf__item dt')].map((d) =>
      plain(d.textContent),
    )
    expect(labels.includes('Distributions et rachats reçus')).toBe(false)
    expect(labels.includes('Distributions reçues')).toBe(true)
    expect(plain(document.body.textContent).includes('valeur et distributions reçues')).toBe(true)
  })
})

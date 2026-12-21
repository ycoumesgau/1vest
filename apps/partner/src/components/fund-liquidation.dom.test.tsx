// @vitest-environment happy-dom
// PAR-41 on a fund in liquidation or liquidated (D2 v139 to v144; lot 3, #301): what each state
// shows and leaves out.
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FundClientLine, FundDetail, FundLiquidation } from '../lib/core'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { FundInLiquidation, FundLiquidated } = await import('./fund-liquidation')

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
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => (document.body.textContent ?? '').replace(/[\u202f\u00a0]/g, ' ')
const headers = () =>
  [...document.querySelectorAll('#cap-positions th, table th')].map((h) => h.textContent?.trim())

// Qorval Patrimoine 2015's half-year report at 30/06/2026, page 1.
const QP2015: FundLiquidation = {
  asOf: '2026-06-30',
  since: '2024-11-27',
  regulatorApprovedOn: '2024-11-20',
  companiesLeft: 31,
  estimatedValue: 1_950_000_000,
  paidPerUnit: 3_500,
  paidGross: true,
  payments: 2,
  netAssets: 2_007_227_874,
  returnSinceOriginBp: 750,
}
const line = (name: string, unitsScaled: number): FundClientLine => ({
  holderId: name,
  name,
  shareClassId: 'a',
  code: 'A',
  unitsScaled,
  unitDecimals: 3,
  currency: 'EUR',
  nav: { date: '2026-06-30', value: '72.55' },
  value: Math.round(unitsScaled * 72.55) / 10,
})
const fund = (over: Partial<FundDetail> = {}): FundDetail =>
  ({
    id: 'f',
    code: 'qorval-patrimoine-2015',
    name: 'Qorval Patrimoine 2015',
    shortName: 'Qorval Patrimoine 2015',
    status: 'liquidation',
    openForSubscription: false,
    legalForm: 'FCPI',
    fundType: 'closed_ended',
    isEltif: false,
    valuationFrequency: 'half_yearly',
    riskIndicator: 7,
    shareClasses: [
      {
        id: 'a',
        code: 'A',
        isin: 'FR1V29528976',
        currency: 'EUR',
        minimumAmount: null,
        entryFeeCapBp: null,
        subscriberKinds: ['natural_person', 'legal_person'],
        retailJourneys: true,
        unitDecimals: 3,
        nominal: 10_000,
        retrocessionBp: 80,
        nav: { date: '2026-06-30', value: '72.550000' },
        fees: [],
        navHistory: [],
      },
    ],
    documents: [],
    liquidation: QP2015,
    clients: { lines: [], otherAdvisers: [] },
    ...over,
  }) as FundDetail

const held = {
  lines: [line('Thibault Lescure', 120_000), line('Corentin Mercadier', 80_000)],
  otherAdvisers: [],
}
const report = {
  id: 'r',
  category: 'periodic_report',
  periodEnd: '2026-06-30',
  publishedAt: '2026-07-30',
} as unknown as FundDetail['documents'][number]

describe('a fund in liquidation (PAR-41-liquidation)', () => {
  it('with clients: their positions and what they received, the report, no retrocession', () => {
    mount(<FundInLiquidation fund={fund({ clients: held, documents: [report] })} locale="fr" />)
    expect(text().includes('Déjà reçu')).toBe(true)
    expect(headers().includes('Déjà reçu')).toBe(true)
    expect(text().includes('Documents publiés')).toBe(true)
    // No agreement sets a retrocession on a fund in liquidation (D2 v139), whatever the class says.
    expect(text().includes('Votre rétrocession')).toBe(false)
    expect(document.querySelector('#positions') !== null).toBe(true)
  })

  it('with clients and no values: the positions stay, without « Déjà reçu »', () => {
    mount(<FundInLiquidation fund={fund({ clients: held, liquidation: null })} locale="fr" />)
    expect(document.querySelector('#positions') !== null).toBe(true)
    expect(headers().includes('Déjà reçu')).toBe(false)
    expect(text().includes('Où en est la liquidation')).toBe(false)
  })

  it('with no client: the empty state, no positions, no document', () => {
    mount(<FundInLiquidation fund={fund()} locale="fr" />)
    expect(text().includes('Aucun de vos clients ne détient ce fonds')).toBe(true)
    expect(document.querySelector('#positions') === null).toBe(true)
    expect(text().includes('Documents publiés')).toBe(false)
  })
})

describe('a liquidated fund (state 2)', () => {
  it('the two blocks and nothing else', () => {
    mount(<FundLiquidated locale="fr" />)
    expect([...document.querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
      'Liquidation terminée',
      'Ce fonds pour votre cabinet',
    ])
    expect(text().includes('Chiffres clés')).toBe(false)
  })
})

// @vitest-environment happy-dom
// PAR-21 « Souscriptions » (D2 v133): the firm's orders under « Avec le cabinet », then what
// she subscribed alone, read only and marked, while she shows it; else the sentence of
// PAR-20 · Mise en relation, états, state 7.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const record = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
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
vi.mock('../../../../../lib/client', () => ({ clientRecord: record }))
vi.mock('../../../../../lib/core', () => ({
  partner: {
    funds: async () => [
      {
        id: 'qfc',
        name: 'Qorval Founders Club',
        shortName: 'QFC',
        shareClasses: [{ id: 'qfc-a', code: 'A' }],
      },
      {
        id: 'vce3',
        name: '1vest Capital Europe 3',
        shortName: 'VCE 3',
        shareClasses: [{ id: 'vce3-a', code: 'A' }],
      },
    ],
    positions: async () => ({
      positions: [
        {
          shareClass: { id: 'qfc-a', code: 'A', unitDecimals: 0 },
          fund: { id: 'qfc', name: 'Qorval Founders Club', status: 'closed' },
          operations: [
            { id: 'op1', type: 'subscription', unitsScaled: 200, subscriptionId: 'own1' },
          ],
        },
      ],
    }),
    requests: async () => [],
  },
}))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({ me: { user: { id: 'u-julien' } }, locale: 'fr' }),
}))

const { ClientSubscriptionsTab } = await import(
  '../../../../../components/client-tab/souscriptions'
)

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

const firmOrder = {
  id: 'firm1',
  fundId: 'vce3',
  shareClassId: 'vce3-a',
  channel: 'advised',
  amount: 4_000_000,
  currency: 'EUR',
  status: 'info_requested',
  ownerRole: 'adviser',
  ownerUserId: 'u-julien',
  statusChangedAt: '2026-11-27T09:00:00.000Z',
  createdAt: '2026-11-20T09:00:00.000Z',
}
const ownOrder = {
  id: 'own1',
  fundId: 'qfc',
  shareClassId: 'qfc-a',
  channel: 'direct',
  amount: 2_050_000,
  currency: 'EUR',
  status: 'units_issued',
  statusChangedAt: '2021-07-15T10:00:00.000Z',
  createdAt: '2021-07-01T10:00:00.000Z',
}
const albane = (shownAt: string | null) => ({
  holder: {
    id: 'h-albane',
    type: 'person',
    person: { civility: 'Mme', firstNames: 'Albane', lastName: 'Ravier' },
    directOrdersShownAt: shownAt,
  },
  file: null,
  subscriptions: [firmOrder],
  direct: shownAt ? [ownOrder] : [],
})

async function render() {
  const node = await ClientSubscriptionsTab({ id: 'h-albane' })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const boxes = () => [...document.querySelectorAll('section.iv-box')]
/** The text as read, the formats' narrow spaces as plain ones. */
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s/g, ' ')

describe('PAR-21 « Souscriptions »: what she subscribed alone (D2 v133)', () => {
  it('lists her own subscription under the firm’s, marked, read only, with her consent’s date', async () => {
    record.mockResolvedValue(albane('2026-11-20T16:32:00.000Z'))
    await render()
    const [firm, alone] = boxes()
    expect(firm?.querySelector('h2')?.textContent).toBe('Avec le cabinet')
    expect(text(firm).includes('1 en cours')).toBe(true)
    expect(firm?.querySelector('a.iv-listitem')?.getAttribute('href')).toBe('/souscriptions/firm1')
    expect(alone?.querySelector('h2')?.textContent).toBe('Souscriptions faites seule')
    expect(alone?.querySelector('.iv-box__head .iv-badge')?.textContent).toBe(
      'Montrées par la cliente',
    )
    const line = alone?.querySelector('.iv-listitem')
    expect(line?.tagName).toBe('DIV')
    expect(alone?.querySelector('a')).toBe(null)
    expect(text(line).includes('Qorval Founders Club, part A · 20 500 €')).toBe(true)
    expect(text(line).includes('Parts émises le 15/07/2021 · 200 parts')).toBe(true)
    expect(line?.querySelector('.iv-badge')?.textContent).toBe('Souscrite en direct')
    expect(
      text(alone).includes(
        'Montrées depuis le 20/11/2026, à la demande d’Albane Ravier, qui peut changer d’avis',
      ),
    ).toBe(true)
  })

  it('says only the sentence of state 7 while she does not show them', async () => {
    record.mockResolvedValue(albane(null))
    await render()
    const alone = boxes()[1]
    expect(alone?.querySelector('.iv-listitem')).toBe(null)
    expect(alone?.querySelector('.iv-badge')).toBe(null)
    expect(alone?.querySelector('.iv-note')?.textContent).toBe(
      'Si Albane Ravier a souscrit seule, ces souscriptions ne vous sont montrées qu’avec son accord. Elle le donne ou le retire dans son espace, à tout moment.',
    )
  })
})

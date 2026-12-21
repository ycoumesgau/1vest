// @vitest-environment happy-dom
// PAR-30 (D2 v133): a subscription a client made alone and shows the firm is listed with the
// firm's, marked « Souscrite en direct », with no link, no action expected and no share of the
// firm's figures.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/souscriptions',
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const base = {
  fundId: 'qfc',
  shareClassId: 'qfc-a',
  currency: 'EUR',
  holderId: 'h-albane',
  holderName: 'Albane Ravier',
  adviserUserId: null,
}
vi.mock('../../../lib/core', () => ({
  partner: {
    subscriptions: async () => [
      {
        ...base,
        id: 'firm1',
        channel: 'advised',
        amount: 4_000_000,
        status: 'info_requested',
        ownerRole: 'adviser',
        ownerUserId: 'u-julien',
        statusChangedAt: '2026-11-27T09:00:00.000Z',
      },
      {
        ...base,
        id: 'own1',
        channel: 'direct',
        amount: 2_050_000,
        status: 'units_issued',
        ownerRole: null,
        ownerUserId: null,
        statusChangedAt: '2021-07-15T10:00:00.000Z',
      },
      {
        ...base,
        id: 'own2',
        channel: 'direct',
        amount: 1_000_000,
        status: 'under_review',
        ownerRole: 'middle_office',
        ownerUserId: null,
        statusChangedAt: '2026-11-29T10:00:00.000Z',
      },
    ],
    funds: async () => [
      {
        id: 'qfc',
        name: 'Qorval Founders Club',
        shortName: 'Qorval Founders Club',
        shareClasses: [{ id: 'qfc-a', code: 'A' }],
      },
    ],
    holders: async () => ({ items: [{ id: 'h-albane' }] }),
    fund: async () => null,
    requests: async () => [],
  },
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({
    me: { user: { id: 'u-julien', displayName: 'Julien Abadie' } },
    locale: 'fr',
    firmAdmin: false,
  }),
}))

const { default: Subscriptions } = await import('./page')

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
async function render(query: Record<string, string>) {
  const node = await Subscriptions({ searchParams: Promise.resolve(query) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s/g, ' ')

describe('PAR-30: her own subscriptions with the firm’s (D2 v133)', () => {
  it('marks her line in the list, with no link and « Aucune »', async () => {
    await render({ vue: 'liste', terminees: '1' })
    const rows = [...document.querySelectorAll('tbody tr')]
    const own = rows.find((r) => text(r).includes('20 500 €'))
    const firm = rows.find((r) => text(r).includes('40 000 €'))
    expect(own?.querySelector('a')).toBe(null)
    expect([...(own?.querySelectorAll('.iv-badge') ?? [])].map((b) => b.textContent)).toEqual([
      'Parts émises',
      'Souscrite en direct',
    ])
    expect(text(own).includes('Aucune')).toBe(true)
    expect(text(own).includes('15/07/2021')).toBe(true)
    expect(firm?.querySelector('a')?.getAttribute('href')).toBe('/souscriptions/firm1')
    expect(text(firm).includes('Souscrite en direct')).toBe(false)
  })

  it('leaves her orders out of the firm’s count, and her card on the board unlinked', async () => {
    await render({})
    expect(text(document.querySelector('.par-head p')).startsWith('1 souscription en cours')).toBe(
      true,
    )
    const cards = [...document.querySelectorAll('.iv-dealcard')]
    const own = cards.find((c) => text(c).includes('10 000 €'))
    expect(own?.tagName).toBe('DIV')
    expect(text(own).includes('Souscrite en direct')).toBe(true)
  })
})

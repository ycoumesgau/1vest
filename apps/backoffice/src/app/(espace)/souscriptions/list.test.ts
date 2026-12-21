import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Subscription } from '../../../lib/core'

// BO-20 as the server renders it, `core`'s reads stood in for: the class filter that BO-61's
// « Voir les N ordres ouverts » links to (#656, D3 v165 `BO-61-eligibilite-etats`, state 7).
const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const A = '1d0f69f3-89f9-41f6-a43f-5ed6931fb23a'
const C = '2e1f69f3-89f9-41f6-a43f-5ed6931fb23b'
const order = (reference: string, shareClassId: string, status = 'awaiting_checks') =>
  ({
    id: reference,
    reference,
    holderId: null,
    holderName: reference,
    clientGroupId: null,
    fundId: FUND,
    shareClassId,
    channel: 'advised',
    amount: 2_000_000,
    currency: 'EUR',
    status,
    ownerRole: 'middle_office',
    ownerUserId: null,
    statusChangedAt: '2026-11-30T10:00:00.000Z',
    createdAt: '2026-11-30T10:00:00.000Z',
    actions: [],
  }) as unknown as Subscription
vi.mock('../../../lib/core', async (actual) => ({
  ...(await actual<typeof import('../../../lib/core')>()),
  allSubscriptions: async () => [
    order('SOUS-A-1', A),
    order('SOUS-A-2', A, 'awaiting_investor'),
    order('SOUS-A-3', A, 'units_issued'),
    order('SOUS-C-1', C),
  ],
  funds: async () =>
    new Map([
      [
        FUND,
        {
          id: FUND,
          name: '1vest Capital Europe 3',
          shortName: 'VCE 3',
          shareClasses: [
            { id: A, code: 'A' },
            { id: C, code: 'C' },
          ],
        },
      ],
    ]),
  holderOf: async () => null,
  fileOf: async () => null,
  subscriptionOf: async () => null,
}))
vi.mock('../../../lib/subjects', () => ({
  adviserOf: async () => ({ firm: null }),
  nameOfHolder: async (_id: string | null, name: string | null) => name ?? '',
}))
vi.mock('../../../lib/say', async (actual) => {
  const { formatsOf } = await import('../../../lib/formats')
  return {
    ...(await actual<typeof import('../../../lib/say')>()),
    words: async () => ({ ...formatsOf('fr'), me: { staffRoles: ['middle_office'], id: 'me' } }),
  }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/souscriptions',
  useSearchParams: () => new URLSearchParams(),
}))

const { default: Subscriptions } = await import('./page')

const render = async (query: Record<string, string>) =>
  renderToStaticMarkup(await Subscriptions({ searchParams: Promise.resolve(query) }))

describe('BO-20, the orders of a class (#656)', () => {
  it('lists only the class’s orders in progress when the address names it', async () => {
    const html = await render({ fonds: FUND, part: A })
    expect(['SOUS-A-1', 'SOUS-A-2'].every((r) => html.includes(r))).toBe(true)
    expect(html.includes('SOUS-A-3')).toBe(false)
    expect(html.includes('SOUS-C-1')).toBe(false)
  })
  it('lists every class of the fund without it', async () => {
    const html = await render({ fonds: FUND })
    expect(html.includes('SOUS-C-1')).toBe(true)
  })
})

describe('BO-20, the orders BO-11 « Voir les n souscriptions » opens (#572)', () => {
  it('lists the orders whose reference starts with the text, any case, ended ones too', async () => {
    const html = await render({ reference: 'sous-a', statut: 'tous' })
    expect(['SOUS-A-1', 'SOUS-A-2', 'SOUS-A-3'].every((r) => html.includes(r))).toBe(true)
    expect(html.includes('SOUS-C-1')).toBe(false)
    expect((await render({ reference: 'A-1', statut: 'tous' })).includes('SOUS-A-1')).toBe(false)
  })
})

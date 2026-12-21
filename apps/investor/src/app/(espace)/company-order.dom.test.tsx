// INV-10 with an order in the name of a firm's company he represents (D1 (suite) v64 4 c, #1247):
// « Signer la souscription de … » once 1vest accepted his powers, to the journey from the fund.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '@/lib/core'

const read = vi.hoisted(() => ({
  subs: [] as unknown[],
  file: null as unknown,
  owner: null as unknown,
  companies: [] as unknown[],
}))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
vi.mock('@1vest/portal/assistant/pinned', () => ({ PinnedViewsSection: () => null }))
vi.mock('@1vest/portal/native/mount', () => ({ ShellAskPush: () => null }))
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    holderId: async () => 'h-1',
    api: {
      me: async () => ({ user: { id: 'u-camille', displayName: 'Camille Vasseur' } }),
      subscriptions: async () => read.subs,
      catalogue: async () => [],
      positions: async () => null,
      holder: async () => read.owner,
      documents: async () => [],
      file: async () => read.file,
      adviserRequests: async () => [],
      requests: async () => [],
      timeline: async () => [
        {
          action: 'subscription.created',
          actorName: 'Julien Abadie',
          actorUserId: 'u-julien',
          occurredAt: '2026-12-18T09:00:00Z',
        },
      ],
      fund: async () => null,
      sessions: async () => ({ sessions: [{ platform: 'ios' }] }),
    },
  }
})
vi.mock('@/lib/company-file-read', () => ({ readMyCompanies: async () => read.companies }))
vi.mock('@/lib/calendar', async (load) => ({
  ...(await load<typeof import('@/lib/calendar')>()),
  calendarItems: async () => [],
  institutional: async () => false,
}))
vi.mock('@/components/app-offer', async (load) => ({
  ...(await load<typeof import('@/components/app-offer')>()),
  AppOffer: () => null,
  appOffered: async () => false,
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('./profil/dossier/mise-a-jour/actions', () => ({ renewIdentity: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const { default: Home } = await import('./page')

const ADVISED = {
  id: 'h-1',
  type: 'person',
  person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
  referent: { name: 'Julien Abadie' },
  adviserFirm: { name: 'Hélianthe Patrimoine', city: 'Lyon' },
}
const order = (id: string, status: string, over: Partial<Subscription> = {}) =>
  ({
    id,
    status,
    channel: 'advised',
    holderId: 'h-1',
    fund: { name: '1vest Capital Europe 3' },
    reference: `1V-${id}`,
    amount: 5_000_000,
    currency: 'EUR',
    createdAt: '2026-11-24T09:00:00Z',
    statusChangedAt: '2026-11-24T09:00:00Z',
    signedAt: null,
    paymentMethod: { method: 'transfer' },
    actions: [],
    ...over,
  }) as unknown as Subscription
const file = (status: string) => ({
  id: 'file-1',
  status,
  rejectedAt: status === 'rejected' ? '2026-12-03T10:00:00Z' : null,
  approvedAt: null,
  nextReviewAt: null,
  update: null,
  blocks: [],
  requirements: [],
  requests: [],
})
const nb = /[  ]/g
const home = async () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(await Home({ searchParams: Promise.resolve({}) }))
  return host
}
const COMPANY = {
  holderId: 'h-rouviere',
  name: 'Rouvière Participations SAS',
  fileId: 'f-rouviere',
  state: 'up_to_date',
  preparedBy: 'Julien Abadie',
  sentAt: '2026-11-28T09:00:00Z',
  approvedAt: '2026-12-17T09:00:00Z',
  role: 'legal_representative',
  office: 'president',
  changed: [],
}
const theirs = (id: string, status: string) =>
  order(id, status, {
    holderId: 'h-rouviere',
    adviserUserId: 'u-julien',
  } as Partial<Subscription>)
const lines = (host: HTMLElement) =>
  [...host.querySelectorAll('.iv-listitem')].map((li) => ({
    title: li.querySelector('.iv-listitem__title')?.textContent?.replace(nb, ' '),
    meta: li.querySelector('.iv-listitem__meta')?.textContent?.replace(nb, ' '),
    go: [...li.querySelectorAll('a')].map((a) => a.getAttribute('href')),
  }))

beforeEach(() => {
  read.subs = []
  read.file = file('approved')
  read.owner = ADVISED
  read.companies = [COMPANY]
})

describe('INV-10: the subscription of his company (D1 (suite) v64 4 c)', () => {
  it('asks him to sign it, named for the company and his function, from the fund', async () => {
    read.subs = [theirs('s-c', 'awaiting_signature')]
    const line = lines(await home()).find((l) => l.title?.startsWith('Signer la souscription'))
    expect(line).toEqual({
      title: 'Signer la souscription de Rouvière Participations SAS',
      meta: '1vest Capital Europe 3 · préparée par Julien Abadie le 18/12/2026 · au titre de la présidence',
      go: ['/souscriptions/s-c', '/souscrire/s-c/fonds'],
    })
  })

  it('offers no signature before 1vest accepted his powers with the file', async () => {
    read.subs = [theirs('s-c', 'awaiting_signature')]
    read.companies = [{ ...COMPANY, state: 'in_review', approvedAt: null }]
    const host = await home()
    expect(host.querySelector('a[href^="/souscrire/s-c"]') === null).toBe(true)
  })

  it('keeps the signature while an update is in 1vest’s review: his powers stand', async () => {
    read.subs = [theirs('s-c', 'awaiting_signature')]
    read.companies = [
      {
        ...COMPANY,
        state: 'in_review',
        approvedAt: null,
        powersAcceptedAt: '2026-12-17T09:00:00Z',
      },
    ]
    const host = await home()
    expect(host.querySelector('a[href="/souscrire/s-c/fonds"]') !== null).toBe(true)
  })

  it('is held by the company’s file, not by hers: refused, his own order only loses « Signer »', async () => {
    read.file = file('rejected')
    read.subs = [theirs('s-c', 'awaiting_signature'), order('s-1', 'awaiting_signature')]
    const host = await home()
    expect(host.querySelector('a[href="/souscrire/s-c/fonds"]') !== null).toBe(true)
    expect(host.querySelector('a[href^="/souscrire/s-1"]') === null).toBe(true)
  })
})

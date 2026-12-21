// INV-10 once 1vest has refused the file (D1 suite v18 `DossierRefuseAppels`, #981): no row
// leads to a signature or to complete an order, so « Aucune action attendue » is left; the card
// « Votre dossier » says the decision, who explains the rest, what no longer happens, with
// « Voir mon dossier », or for a direct client « Écrire à 1vest ».

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '@/lib/core'

const read = vi.hoisted(() => ({
  subs: [] as unknown[],
  file: null as unknown,
  owner: null as unknown,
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
      timeline: async () => [],
      fund: async () => null,
      sessions: async () => ({ sessions: [{ platform: 'ios' }] }),
    },
  }
})
vi.mock('@/lib/company-file-read', () => ({ readMyCompanies: async () => [] }))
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
const card = (host: HTMLElement) =>
  host.querySelector('[aria-labelledby="h-maj"]') as HTMLElement | null

beforeEach(() => {
  read.subs = [order('s-1', 'awaiting_signature')]
  read.file = file('rejected')
  read.owner = ADVISED
})

describe('INV-10 on a file 1vest refused (#981)', () => {
  it('offers no signature, and says the decision in « Votre dossier »', async () => {
    const host = await home()
    expect(host.querySelector('a[href^="/souscrire/"]') === null).toBe(true)
    expect(host.textContent?.includes('Aucune action attendue')).toBe(true)
    const box = card(host)
    expect(box?.querySelector('h3')?.textContent).toBe('Votre dossier')
    expect(box?.querySelector('.iv-outcome__title')?.textContent).toBe(
      '1vest n’a pas validé votre dossier',
    )
    expect(box?.querySelector('.iv-outcome__text')?.textContent?.replace(nb, ' ')).toContain(
      'Décision du 03/12/2026. Votre conseiller, Julien Abadie, vous explique la suite. Le dossier ne se modifie plus, et votre souscription en attente ne peut pas être signée.',
    )
    const go = box?.querySelector('a')
    expect([go?.getAttribute('href'), go?.textContent]).toEqual([
      '/profil/dossier',
      'Voir mon dossier',
    ])
    // Her order in progress waits on no one online.
    expect(host.querySelector('.inv-ongoing .iv-owner--none') !== null).toBe(true)
  })

  it('takes away « Compléter » too, and counts no order that already left her', async () => {
    read.subs = [order('s-1', 'awaiting_investor'), order('s-2', 'under_review')]
    const host = await home()
    // The order already signed keeps who holds it; the one left unsigned shows no one.
    const owners = [...host.querySelectorAll('.inv-ongoing .iv-owner')].map((o) =>
      o.classList.contains('iv-owner--none'),
    )
    expect(owners).toEqual([true, false])
    expect(host.querySelector('a[href^="/souscrire/"]') === null).toBe(true)
    expect(
      card(host)
        ?.textContent?.replace(nb, ' ')
        .includes('votre souscription en attente ne peut pas être signée'),
    ).toBe(true)
    read.subs = [order('s-2', 'under_review')]
    const none = card(await home())?.textContent?.replace(nb, ' ') ?? ''
    expect(none.includes('Le dossier ne se modifie plus.')).toBe(true)
    expect(none.includes('en attente')).toBe(false)
  })

  it('sends a direct client to write to 1vest', async () => {
    read.owner = { ...ADVISED, referent: null, adviserFirm: null }
    read.subs = [order('s-1', 'awaiting_investor', { channel: 'direct' })]
    const box = card(await home())
    expect(
      box?.textContent?.replace(nb, ' ').includes('Pour en savoir plus, écrivez à 1vest.'),
    ).toBe(true)
    const go = box?.querySelector('a')
    expect([go?.getAttribute('href'), go?.textContent]).toEqual([
      '/profil/aide?sujet=investor_file',
      'Écrire à 1vest',
    ])
  })

  it('leaves the home of an approved file as it was', async () => {
    read.file = file('approved')
    const host = await home()
    expect(host.querySelector('a[href="/souscrire/s-1/informations"]') !== null).toBe(true)
    expect(card(host) === null).toBe(true)
  })

  it('counts an order with her adviser among those left unsigned', async () => {
    read.subs = [order('s-1', 'awaiting_adviser'), order('s-2', 'awaiting_signature')]
    const text = card(await home())?.textContent?.replace(nb, ' ') ?? ''
    expect(text.includes('vos souscriptions en attente ne peuvent pas être signées')).toBe(true)
  })
})

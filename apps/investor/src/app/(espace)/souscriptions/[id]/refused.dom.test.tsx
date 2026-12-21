// INV-34 once 1vest has refused the file (D1 suite v18 `DossierRefuseAppels`, #981): an order
// left unsigned says why before any click, « Voir mon dossier » in place of « Relire et signer »,
// its step « Bloqué » with no « À vous d'agir », the form not offered, the cancellation kept.

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '@/lib/core'

const read = vi.hoisted(() => ({
  sub: null as unknown,
  file: null as unknown,
  owner: null as unknown,
}))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
vi.mock('@/lib/order', () => ({
  loadOrder: async () => ({
    sub: read.sub,
    fund: { id: 'f-1', name: '1vest Capital Europe 3', documents: [] },
    shareClass: { code: 'A' },
    timeline: [
      {
        id: 't1',
        action: 'subscription.created',
        occurredAt: '2026-11-24T09:00:00Z',
        actorUserId: 'u-adviser',
        actorName: 'Julien Abadie',
        toStatus: 'awaiting_investor',
      },
    ],
    owner: read.owner,
    prepared: { at: '2026-11-24T09:00:00Z' },
  }),
}))
vi.mock('@/lib/core', async (load) => {
  const real = await load<typeof import('@/lib/core')>()
  return {
    ...real,
    holderRole: async () => null,
    api: {
      me: async () => ({ user: { id: 'u-camille', displayName: 'Camille Vasseur' } }),
      requests: async () => [],
      file: async () => read.file,
      documents: async () => [],
      payments: async () => [],
      orderRequirements: async () => [],
    },
  }
})
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/lib/tunnel', () => ({ institutionalPath: async () => '/engagement' }))
vi.mock('@/components/app-offer', async (load) => ({
  ...(await load<typeof import('@/components/app-offer')>()),
  AppOffer: () => null,
}))
vi.mock('./actions', () => ({ cancelOrder: vi.fn(), deleteDraft: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const { default: Tracking } = await import('./page')

const ADVISED = {
  person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
  referent: { name: 'Julien Abadie' },
  adviserFirm: { name: 'Hélianthe Patrimoine', city: 'Lyon' },
  type: 'person',
}
const order = (over: Partial<Subscription> = {}) =>
  ({
    id: 's-1',
    status: 'awaiting_signature',
    channel: 'advised',
    holderId: 'h-1',
    adviserUserId: 'u-adviser',
    adviser: { name: 'Julien Abadie' },
    firm: { name: 'Hélianthe Patrimoine' },
    reference: '1V-2026-0042',
    amount: 5_000_000,
    currency: 'EUR',
    createdAt: '2026-11-24T09:00:00Z',
    statusChangedAt: '2026-11-24T09:00:00Z',
    signedAt: null,
    paymentMethod: { method: 'transfer' },
    dealing: null,
    actions: ['cancel'],
    ...over,
  }) as unknown as Subscription
const file = (status: string) => ({
  id: 'file-1',
  status,
  rejectedAt: status === 'rejected' ? '2026-12-03T10:00:00Z' : null,
  update: null,
  blocks: [],
  requirements: [],
  requests: [],
})
const nb = /[  ]/g
const page = async () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(await Tracking({ params: Promise.resolve({ id: 's-1' }) }))
  return host
}

beforeEach(() => {
  read.sub = order()
  read.file = file('rejected')
  read.owner = ADVISED
})

describe('INV-34 an unsigned order on a file 1vest refused (#981)', () => {
  it('says why and sends to the file, never to the signature', async () => {
    const host = await page()
    const banner = host.querySelector('.iv-banner--error')
    expect(banner?.getAttribute('role')).toBe('status')
    expect(banner?.textContent?.replace(nb, ' ')).toBe(
      '1vest n’a pas validé votre dossierCette souscription ne peut pas être signée. Décision du 03/12/2026 : votre conseiller, Julien Abadie, vous explique la suite.Voir mon dossierÉcrire à mon conseiller',
    )
    const links = [...(banner?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))
    // #1258: « Écrire à mon conseiller » opens the form on « Une souscription », this one chosen.
    expect(links[0]).toBe('/profil/dossier')
    expect(links[1]).toBe('/profil/conseiller/ecrire?sujet=subscription&souscription=s-1')
    expect(host.querySelector('a[href^="/souscrire/"]') === null).toBe(true)
  })

  it('blocks the step to sign, with no « À vous d’agir », and keeps the cancellation', async () => {
    const host = await page()
    const current = host.querySelector('.iv-tl--current')
    expect(current?.querySelector('.iv-sr')?.textContent?.replace(nb, ' ')).toBe('Bloqué : ')
    expect(current?.querySelector('.iv-tl__meta')?.textContent?.replace(nb, ' ')).toBe(
      'Impossible tant que votre dossier n’est pas validé',
    )
    expect(current?.querySelector('.iv-owner') === null).toBe(true)
    expect(host.textContent?.includes('Annuler ma souscription')).toBe(true)
  })

  it('tells a direct client to write to 1vest', async () => {
    read.sub = order({
      channel: 'direct',
      status: 'awaiting_investor',
      adviser: null,
      firm: null,
    } as Partial<Subscription>)
    read.owner = { ...ADVISED, referent: null, adviserFirm: null }
    const banner = (await page()).querySelector('.iv-banner--error')
    expect(
      banner?.textContent
        ?.replace(nb, ' ')
        .includes('Décision du 03/12/2026. Pour en savoir plus, écrivez à 1vest.'),
    ).toBe(true)
  })

  it('leaves a signed order, and a file not refused, as they were', async () => {
    read.file = file('approved')
    let host = await page()
    expect(host.querySelector('.iv-banner--error') === null).toBe(true)
    expect(host.querySelector('a[href="/souscrire/s-1/informations"]') !== null).toBe(true)
    read.file = file('rejected')
    read.sub = order({ status: 'signed', signedAt: '2026-11-25T09:00:00Z' })
    host = await page()
    expect(host.querySelector('.iv-banner--error') === null).toBe(true)
  })
})

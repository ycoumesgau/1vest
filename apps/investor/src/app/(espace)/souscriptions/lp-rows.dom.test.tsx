// INV-33 « Mes souscriptions » for an LP team (happy-dom, D1 (suite) v11 `EntiteAChoisir`): its
// orders in progress are listed from their tunnels beside the retail ones, the newest first, each
// row to the tunnel where it stands; one whose tunnel cannot be read is left out, and a finished
// one is not « En cours ».

import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
const LP = '7d3c2a1e-0b4f-4c6a-9e8d-1f2a3b4c5d6e'
const GONE = '8e4d3b2f-1c5a-4d7b-8f9e-2a3b4c5d6e7f'
const lp = (id: string, over: object) => ({
  id,
  reference: 'SOUS-CA4E0D44',
  fundId: 'f',
  shareClassId: 'c',
  shareClass: { id: 'c', code: 'I' },
  channel: 'institutional',
  amount: null,
  currency: 'EUR',
  status: 'invited',
  createdAt: '2026-12-07T09:00:00Z',
  statusChangedAt: '2026-12-07T09:00:00Z',
  startedBy: { by: 'client', userId: 'u1', name: 'Hugues Montclar', at: '' },
  ...over,
})
const CANCELLED = '3a1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const retail = (id: string, createdAt: string, name: string) => ({
  id,
  reference: `SOUS-${id}`,
  fundId: 'rf',
  fund: { id: 'rf', name },
  shareClassId: null,
  channel: 'direct',
  amount: 1_000_000,
  currency: 'EUR',
  status: 'awaiting_signature',
  createdAt,
  statusChangedAt: createdAt,
  signedAt: null,
  paymentMethod: { method: 'transfer', directDebitOffered: false, mandate: null },
})
const subs = [
  lp(LP, {}),
  // Its tunnel unread: left out, never a retail row.
  lp(GONE, { createdAt: '2026-12-06T09:00:00Z' }),
  // Over: not « En cours ».
  lp(CANCELLED, { status: 'cancelled', createdAt: '2026-12-05T09:00:00Z' }),
  // Not sent to the team yet, and a confirmed commitment (terminal): neither is « En cours ».
  lp('4b2c3d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e', { status: 'initiated' }),
  lp('5c3d4e6f-7a8b-4c9d-0e1f-2a3b4c5d6e7f', { status: 'commitment_confirmed' }),
  // Retail orders on either side of it: one list, the newest first.
  retail('r-new', '2026-12-08T09:00:00Z', 'Fonds récent'),
  retail('r-old', '2026-12-01T09:00:00Z', 'Fonds ancien'),
]
vi.mock('@/lib/core', async (load) => ({
  ...(await load<object>()),
  holderId: async () => null,
  api: {
    subscriptions: async () => subs,
    catalogue: async () => [],
    me: async () => ({ user: { id: 'u1' } }),
    timeline: async () => [],
    payments: async () => [],
  },
}))
vi.mock('@/lib/group', () => ({
  groupId: async () => 'g',
  readGroup: async () => ({ group: { name: 'Groupe Montclar' }, entities: [{ holderId: 'h1' }] }),
}))
// `core` as the portal reads it: each order's tunnel and INV-60, but a 404 for the unread one.
const state = { refused: false }
const tunnel = (id: string) => ({
  subscriptionId: id,
  reference: 'SOUS-CA4E0D44',
  status: 'invited',
  fund: { id: 'f', name: '1vest Scale-up Fund IV' },
  entity: null,
  phases: [{ key: 'vehicle', state: 'current', lockedBy: null }],
  current: 'vehicle',
  expected: state.refused
    ? { party: 'none', suspended: 'file_rejected', rejectedAt: '2026-12-17T10:00:00Z' }
    : { party: 'you', phase: 'vehicle', items: { vehicle: 1 } },
})
vi.mock('@1vest/portal/server', async (load) => ({
  ...(await load<object>()),
  caller: async () => ({}),
  callCore: async (path: string) => {
    const [, , id, what] = path.split('/')
    if (!id || id === GONE) return new Response(null, { status: 404 })
    return what === 'tunnel'
      ? Response.json(tunnel(id))
      : Response.json({ entities: [{ holderId: 'h1' }] })
  },
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { default: SubscriptionsPage } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('INV-33 for an LP team', () => {
  it('lists its order in progress from its tunnel, to INV-60, never the retail tracking', async () => {
    const page = await SubscriptionsPage({ searchParams: Promise.resolve({}) })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(page))
    const ongoing = host.querySelector('#cap-cours')?.closest('table')
    const rows = [...(ongoing?.querySelectorAll('tbody tr') ?? [])]
    expect(rows.map((r) => r.querySelector('a')?.textContent)).toEqual([
      'Fonds récent',
      '1vest Scale-up Fund IV',
      'Fonds ancien',
    ])
    const lpRow = rows[1]
    const text = (lpRow?.textContent ?? '').replace(/[  ]/g, ' ')
    expect(text.includes('1vest Scale-up Fund IV')).toBe(true)
    expect(text.includes('Part I · lancée par vous · Groupe Montclar, entité à choisir')).toBe(true)
    expect(text.includes('Entité à choisir')).toBe(true)
    expect(text.includes('—')).toBe(true)
    expect(lpRow?.querySelector('a')?.getAttribute('href')).toBe(`/engagement/${LP}/entite`)
    expect(host.innerHTML.includes(`/souscriptions/${LP}`)).toBe(false)
    // Its cancelled order has no retail tracking to open from « Terminées ».
    expect(host.innerHTML.includes(`/souscriptions/${CANCELLED}`)).toBe(false)
    act(() => root.unmount())
    host.remove()
  })

  it('says « Signature impossible » and why once the entity’s file is refused (#1009)', async () => {
    state.refused = true
    const page = await SubscriptionsPage({ searchParams: Promise.resolve({}) })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(page))
    const row = [...host.querySelectorAll('#cap-cours ~ * tbody tr, table tbody tr')].find((r) =>
      r.textContent?.includes('1vest Scale-up Fund IV'),
    )
    const badge = row?.querySelector('.iv-badge--error')
    expect(badge?.textContent).toBe('Signature impossible')
    expect(badge?.parentElement?.textContent).toBe(
      'Signature impossible dossier de l’entité refusé',
    )
    act(() => root.unmount())
    host.remove()
    state.refused = false
  })
})

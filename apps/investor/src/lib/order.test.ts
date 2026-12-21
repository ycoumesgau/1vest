// INV-52 to INV-54 of an order `core` holds with the team (D1 v215): reached by their address,
// they send back to its state; any other order loads as before.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from './core'

let sub: Partial<Subscription> | null = null
let file: { status: string } | null = null
let holder: { id: string; type: string } | null = null
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('./core', () => ({
  holderId: async () => 'h-1',
  api: {
    subscription: async () => sub,
    catalogue: async () => ({ funds: [] }),
    timeline: async () => [],
    holder: async () => holder,
    file: async () => file,
    fund: async () => null,
  },
}))
let companies: { holderId: string }[] = []
vi.mock('./company-file-read', () => ({ readMyCompanies: async () => companies }))
vi.mock('./orders', () => ({ fundOf: () => ({ fund: null, shareClass: null }) }))

const { loadOrder } = await import('./order')

beforeEach(() => {
  file = null
  holder = null
  companies = []
  sub = { id: 's-1', status: 'awaiting_investor', channel: 'direct', holderId: 'h-1' }
})

describe('loadOrder, an order held with the team', () => {
  it('sends the amount, the declarations and the signature back to its state', async () => {
    sub = { ...sub, blockedBy: ['us_person'] }
    await expect(loadOrder('s-1', { journey: true, ordering: true })).rejects.toThrow(
      'redirect /souscrire/s-1/dossier-envoye',
    )
    // Its file's steps and its state still load.
    expect((await loadOrder('s-1', { journey: true })).sub.id).toBe('s-1')
  })

  it('sends an advised order to its state from its first steps too (D1 v217)', async () => {
    sub = { ...sub, channel: 'advised', blockedBy: ['outside_eea'] }
    await expect(loadOrder('s-1', { journey: true, entry: true })).rejects.toThrow(
      'redirect /souscrire/s-1/avec-votre-conseiller',
    )
    await expect(loadOrder('s-1', { journey: true, ordering: true })).rejects.toThrow(
      'redirect /souscrire/s-1/avec-votre-conseiller',
    )
    expect((await loadOrder('s-1', { journey: true })).sub.id).toBe('s-1')
    // A direct order still fills its file from the fund on.
    sub = { ...sub, channel: 'direct' }
    expect((await loadOrder('s-1', { journey: true, entry: true })).sub.id).toBe('s-1')
  })

  it('opens her own draft in the journey, never its tracking (D1 v236)', async () => {
    sub = { ...sub, status: 'draft', channel: 'advised' }
    expect((await loadOrder('s-1', { journey: true, ordering: true })).sub.id).toBe('s-1')
    sub = { ...sub, status: 'awaiting_adviser' }
    await expect(loadOrder('s-1', { journey: true })).rejects.toThrow('redirect /souscriptions/s-1')
  })

  it('loads any other order as before', async () => {
    expect((await loadOrder('s-1', { journey: true, ordering: true })).sub.id).toBe('s-1')
    sub = { ...sub, blockedBy: [] }
    expect((await loadOrder('s-1', { journey: true, ordering: true })).sub.id).toBe('s-1')
    sub = { ...sub, channel: 'advised' }
    expect((await loadOrder('s-1', { journey: true, entry: true })).sub.id).toBe('s-1')
  })
})

describe('loadOrder, a file 1vest refused (#981)', () => {
  it('sends a step of the journey to the order’s page, which says why (D1 suite v18)', async () => {
    file = { status: 'rejected' }
    for (const status of ['draft', 'awaiting_investor', 'awaiting_signature']) {
      sub = { ...sub, status }
      await expect(loadOrder('s-1', { journey: true })).rejects.toThrow(
        'redirect /souscriptions/s-1',
      )
    }
    // The order's page itself loads.
    expect((await loadOrder('s-1')).sub.id).toBe('s-1')
    // Any other file, the journey as before.
    file = { status: 'approved' }
    expect((await loadOrder('s-1', { journey: true })).sub.id).toBe('s-1')
  })
})

describe('loadOrder, an order in a company’s name (D1 (suite) v64 4 c)', () => {
  it('runs the company’s rail, the order’s steps from the fund; his own runs the return rail', async () => {
    sub = { ...sub, channel: 'advised', status: 'awaiting_signature', holderId: 'h-co' }
    holder = { id: 'h-co', type: 'legal_entity' }
    companies = [{ holderId: 'h-co' }]
    expect((await loadOrder('s-1', { journey: true })).flow).toBe('societe')
    // An LP team's entity, not among his firm's companies, keeps the order's own rail.
    companies = [{ holderId: 'h-other' }]
    expect((await loadOrder('s-1', { journey: true })).flow).not.toBe('societe')
    holder = { id: 'h-1', type: 'person' }
    expect((await loadOrder('s-1', { journey: true })).flow).toBe('retour')
  })
})

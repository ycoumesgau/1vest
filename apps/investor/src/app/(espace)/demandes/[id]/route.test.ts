// A request named alone (`/demandes/{id}`, a notification's link): where it leads (#934).

import { afterEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({
  request: null as null | {
    subscriptionId: string | null
    investorFileId: string | null
    addresseeRole?: string
    addresseeUserId?: string
  },
  file: { id: 'file-1' } as null | { id: string },
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@/lib/core', () => ({
  holderId: async () => 'h-1',
  api: {
    request: async () => read.request,
    file: async () => read.file,
    me: async () => ({ user: { id: 'u-1' } }),
  },
}))

const { GET } = await import('./route')
const go = () =>
  GET(new Request('http://x/demandes/r-1'), { params: Promise.resolve({ id: 'r-1' }) })

afterEach(() => {
  read.request = null
  read.file = { id: 'file-1' }
})

describe('/demandes/{id}', () => {
  it('a request of an order: its answer screen (INV-56)', async () => {
    read.request = { subscriptionId: 's-1', investorFileId: null }
    await expect(go()).rejects.toThrow('redirect /souscriptions/s-1/demandes/r-1')
  })

  const hers = { addresseeRole: 'investor', addresseeUserId: 'u-1' }

  it('a request of her file: its answer page (#934)', async () => {
    read.request = { subscriptionId: null, investorFileId: 'file-1', ...hers }
    await expect(go()).rejects.toThrow(/^redirect \/profil\/dossier\/demandes\/r-1$/)
  })

  it('a request of her file to her adviser, or to another member: the profile', async () => {
    read.request = { subscriptionId: null, investorFileId: 'file-1', ...hers }
    read.request.addresseeRole = 'adviser'
    await expect(go()).rejects.toThrow(/^redirect \/profil$/)
    read.request = { subscriptionId: null, investorFileId: 'file-1', ...hers }
    read.request.addresseeUserId = 'u-2'
    await expect(go()).rejects.toThrow(/^redirect \/profil$/)
  })

  it('a request of another holder’s file: the profile, as before', async () => {
    read.request = { subscriptionId: null, investorFileId: 'file-2', ...hers }
    await expect(go()).rejects.toThrow(/^redirect \/profil$/)
    read.file = null
    await expect(go()).rejects.toThrow(/^redirect \/profil$/)
  })

  it('a request the session may not read: the home', async () => {
    await expect(go()).rejects.toThrow(/^redirect \/$/)
  })
})

// INV-33 with an order in the name of a company he signs for (D1 (suite) v64 4 c, #1247): the
// « Titulaire » filter (Tout, En votre nom, the company) once a line is in its name, each such
// line « Au nom de … »; the choice is the address, so the server lists only its lines.

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/souscriptions',
}))
const order = (id: string, holderId: string, name: string) => ({
  id,
  reference: `SOUS-${id}`,
  holderId,
  fundId: 'rf',
  fund: { id: 'rf', name },
  shareClassId: null,
  channel: 'advised',
  amount: 1_000_000,
  currency: 'EUR',
  status: 'awaiting_signature',
  createdAt: '2026-12-18T09:00:00Z',
  statusChangedAt: '2026-12-18T09:00:00Z',
  signedAt: null,
  paymentMethod: { method: 'transfer', directDebitOffered: false, mandate: null },
})
const read = vi.hoisted(() => ({ subs: [] as unknown[], companies: [] as unknown[] }))
vi.mock('@/lib/core', async (load) => ({
  ...(await load<object>()),
  holderId: async () => 'h-1',
  api: {
    subscriptions: async () => read.subs,
    catalogue: async () => [],
    positions: async () => null,
    me: async () => ({ user: { id: 'u1' } }),
    timeline: async () => [],
    payments: async () => [],
  },
}))
vi.mock('@/lib/company-file-read', () => ({ readMyCompanies: async () => read.companies }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { default: SubscriptionsPage } = await import('./page')
const COMPANY = {
  holderId: 'h-co',
  name: 'Rouvière Participations SAS',
  fileId: 'f-co',
  state: 'up_to_date',
  preparedBy: 'Julien Abadie',
  sentAt: '2026-11-28T09:00:00Z',
  approvedAt: '2026-12-17T09:00:00Z',
  role: 'legal_representative',
  office: 'president',
  changed: [],
}
const page = async (titulaire?: string) => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    await SubscriptionsPage({ searchParams: Promise.resolve(titulaire ? { titulaire } : {}) }),
  )
  return host
}
const rows = (host: HTMLElement) =>
  [...host.querySelectorAll('#cap-cours ~ * tbody tr, table tbody tr')].map((r) =>
    (r.textContent ?? '').replace(/[  ]/g, ' '),
  )

beforeEach(() => {
  read.companies = [COMPANY]
  read.subs = [order('s-1', 'h-1', 'Fonds à elle'), order('s-c', 'h-co', 'Fonds de la société')]
})

describe('INV-33 « Titulaire » (D1 (suite) v64 4 c)', () => {
  it('offers Tout, En votre nom and the company, and names the company’s line', async () => {
    const host = await page()
    const filter = host.querySelector('[role="radiogroup"]')
    expect(filter?.getAttribute('aria-label')).toBe('Titulaire')
    expect(
      [...(filter?.querySelectorAll('[role="radio"]') ?? [])].map((b) => b.textContent),
    ).toEqual(['Tout', 'En votre nom', 'Rouvière Participations SAS'])
    const lines = rows(host)
    expect(lines.length).toBe(2)
    expect(lines.filter((l) => l.includes('Au nom de Rouvière Participations SAS')).length).toBe(1)
    expect(lines.find((l) => l.includes('Fonds de la société'))).toContain('Au nom de Rouvière')
  })

  it('lists his own lines alone, or the company’s alone', async () => {
    expect(rows(await page('mine')).map((l) => l.includes('Fonds à elle'))).toEqual([true])
    expect(rows(await page('h-co')).map((l) => l.includes('Fonds de la société'))).toEqual([true])
    // An unknown choice reads as « Tout ».
    expect(rows(await page('h-other')).length).toBe(2)
  })

  it('shows no filter while no line is in a company’s name', async () => {
    read.subs = [order('s-1', 'h-1', 'Fonds à elle')]
    expect((await page()).querySelector('[role="radiogroup"]')).toBe(null)
  })
})

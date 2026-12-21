// @vitest-environment happy-dom
// PAR-20 (D2 v148): a household of several clients is one line, « Foyer Santerre », that links to
// its file, says its persons and subscribers, and adds up their value.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/clients',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const SANTERRE = {
  id: 'hh-santerre',
  name: 'Foyer Santerre',
  members: [
    { firstNames: 'Olivier', lastName: 'Santerre' },
    { firstNames: 'Anne', lastName: 'Santerre' },
  ],
}
const line = (
  id: string,
  name: string,
  type: 'person' | 'legal_entity',
  amount: number,
  status: string,
  household: { id: string; name: string | null; members: typeof SANTERRE.members } | null,
) => ({
  id,
  type,
  name,
  referent: { id: 'u-nadia', name: 'Nadia Ferrand' },
  file: {
    id: `f-${id}`,
    status,
    nextReviewAt: '2027-04-14',
    dueOn: null,
    due: null,
    overdue: false,
  },
  awaiting: null,
  value: { amount, currency: 'EUR', navTo: '2026-11-13' },
  funds: [],
  household,
})
const ROUVIERE = {
  id: 'hh-rouviere',
  name: null,
  members: [{ firstNames: 'Étienne', lastName: 'Rouvière' }],
}
const items = [
  line('h-alcyon', 'Alcyon Invest', 'legal_entity', 12_396_940, 'approved', SANTERRE),
  line('h-margaux', 'Margaux Delorme', 'person', 1_000_000, 'approved', null),
  line('h-olivier', 'Olivier Santerre', 'person', 14_813_520, 'approved', SANTERRE),
  line('h-sp', 'Santerre Participations', 'legal_entity', 15_296_215, 'restricted', SANTERRE),
  line('h-rouviere', 'Étienne Rouvière', 'person', 0, 'draft', ROUVIERE),
  line('h-rp', 'Rouvière Participations SAS', 'legal_entity', 0, 'draft', ROUVIERE),
]
vi.mock('../../../lib/core', () => ({
  partner: {
    holders: async () => ({
      inScope: items.length,
      total: items.length,
      people: 3,
      households: 2,
      items,
    }),
  },
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({
    me: { user: { id: 'u-julien' }, firms: [{ name: 'Hélianthe Patrimoine' }] },
    locale: 'fr',
  }),
}))

const { default: Clients } = await import('./page')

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

describe('PAR-20, a household of several clients (D2 v148)', () => {
  it('is one line, linked to its file, with its persons, subscribers, file and value', async () => {
    const node = await Clients({ searchParams: Promise.resolve({}) })
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(node))
    const rows = [...document.querySelectorAll('tbody tr')]
    expect(rows.length).toBe(3)
    // The persons and their households, core's counts (D2 v210 PAR-20).
    expect(document.querySelector('.par-head p')?.textContent?.replace(/\s/g, ' ')).toBe(
      '3 clients, en 2 foyers',
    )
    const household = rows.find((r) => r.querySelector('a[href="/clients/foyers/hh-santerre"]'))
    const text = (household?.textContent ?? '').replace(/\s/g, ' ')
    expect(text.includes('Foyer Santerre')).toBe(true)
    expect(text.includes('Olivier et Anne Santerre · en nom propre et 2 sociétés')).toBe(true)
    expect(text.includes('Opérations restreintes')).toBe(true)
    expect(text.includes('Santerre Participations')).toBe(true)
    expect(text.includes('425 067 €')).toBe(true)
    expect(document.querySelector('a[href="/clients/h-olivier"]')).toBeNull()
    expect(document.querySelector('a[href="/clients/h-margaux"]')).not.toBeNull()
    // A client alone with their company (D2 v149): their line, the company under it.
    const alone = rows.find((r) => r.querySelector('a[href="/clients/h-rouviere"]'))
    expect((alone?.textContent ?? '').includes('avec Rouvière Participations SAS')).toBe(true)
    expect(document.querySelector('a[href="/clients/h-rp"]')).toBeNull()
  })
})

describe('PAR-20, the « non lu » dot of a company’s message (D2 v217 state 8, #1307)', () => {
  it('dots the client alone with the company, and the household, counting all their lines', async () => {
    const at = (id: string) => items.find((i) => i.id === id) as { unreadMessages?: number }
    at('h-rp').unreadMessages = 1
    at('h-sp').unreadMessages = 2
    at('h-olivier').unreadMessages = 1
    const node = await Clients({ searchParams: Promise.resolve({}) })
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(node))
    delete at('h-rp').unreadMessages
    delete at('h-sp').unreadMessages
    delete at('h-olivier').unreadMessages
    const said = (href: string) =>
      document.querySelector(`a[href="${href}"]`)?.parentElement?.querySelector('.iv-sr')
        ?.textContent
    expect(said('/clients/h-rouviere')).toBe(', 1 message non lu')
    expect(said('/clients/foyers/hh-santerre')).toBe(', 3 messages non lus')
    expect(said('/clients/h-margaux')).toBeUndefined()
  })
})

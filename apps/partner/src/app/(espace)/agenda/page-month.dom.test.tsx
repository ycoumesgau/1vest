// @vitest-environment happy-dom
// PAR-27 « Mois » (D2 v153 `PAR-27-mois`, v157 `PAR-27-etats` 11, D0 v107): the month asked of
// `core`, one entry per day, kind and fund with its clients, the month's line, the text that ends
// it, « Période » kept for the list, the view kept for the session.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = { status: number; body?: { items: unknown[]; next: string | null } }
const calendar = vi.hoisted(() =>
  vi.fn((_query: Record<string, string>): Answer => ({ status: 200 })),
)
const kept = vi.hoisted(() => ({ view: undefined as string | undefined }))
const holders = vi.hoisted(() => new Map<string, unknown>())
const book = vi.hoisted(() => ({ items: null as unknown[] | null, fails: false }))
const firm = vi.hoisted(() => ({
  catalogue: [] as unknown[],
  team: null as { userId: string; name: string }[] | null,
}))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't' }),
  callCore: async (_path: string, init: { query: Record<string, string> }) => {
    const answer = calendar(init.query)
    return { status: answer.status, json: async () => answer.body }
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      name === 'par_agenda_view' && kept.view ? { value: kept.view } : undefined,
    set: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/agenda',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../lib/core', () => ({
  partner: {
    catalogue: async () => firm.catalogue,
    holder: async (id: string) => holders.get(id) ?? null,
    firm: async () => (firm.team ? { team: firm.team } : null),
    holders: async () => {
      if (book.fails) throw new Error('core unavailable')
      return book.items ? { inScope: book.items.length, items: book.items } : null
    },
  },
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({
    locale: 'fr',
    firmAdmin: false,
    me: { user: { id: 'u-julien', displayName: 'Julien Abadie' } },
  }),
}))

const { default: Agenda } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const CI2018 = { id: 'f-oi', name: 'Cap Innovation 2018', shortName: null }
const item = (key: string, date: string, holder: string, amount: number | null) => ({
  key,
  kind: 'distribution',
  date,
  status: 'to_receive',
  subjectId: 'e-1',
  holder: { id: `h-${holder}`, name: holder, gender: 'female' },
  fund: CI2018,
  amount,
  currency: 'EUR',
  perUnit: '100.00',
  units: null,
  tranche: null,
  first: false,
  example: true,
  reason: null,
  adviser: null,
  restricted: false,
})
const DECEMBER = [
  item('a', '2026-12-15', 'Camille Vasseur', 370_000),
  item('b', '2026-12-15', 'Léonie Barthès', 240_000),
]

let root: Root | undefined
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-27T10:00:00Z'))
})
afterAll(() => vi.useRealTimers())
beforeEach(() => {
  kept.view = undefined
  holders.clear()
  book.items = null
  book.fails = false
  firm.catalogue = []
  firm.team = null
  calendar.mockReset()
  calendar.mockImplementation(() => ({ status: 200, body: { items: DECEMBER, next: null } }))
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
async function render(query: Record<string, string> = {}) {
  const node = await Agenda({ searchParams: Promise.resolve(query) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/[\s  ]+/g, ' ').trim()
const options = (name: string) =>
  [...(document.querySelector<HTMLSelectElement>(`select[name="${name}"]`)?.options ?? [])].map(
    (o) => o.text,
  )
const line = (id: string, name: string, referent: [string, string]) => ({
  id,
  type: 'person',
  name,
  referent: { id: referent[0], name: referent[1] },
  file: null,
})
/** The query of the filtered read: the second call, the first being the scope's. */
const asked = () => calendar.mock.calls[1]?.[0] ?? {}

describe('PAR-27 « Mois »', () => {
  it('asks the month shown up to the end of the list’s period, and draws the calendar', async () => {
    await render({ vue: 'mois', mois: '2026-12' })
    expect(asked()).toMatchObject({ from: '2026-12-01', to: '2027-02-28' })
    expect(text(document.querySelector('.iv-month__title'))).toBe('Décembre 2026')
    // « Période » is the list's; the view and the month go with the filters.
    expect(document.querySelector('[name="periode"]')).toBe(null)
    expect(document.querySelector<HTMLInputElement>('input[name="vue"]')?.value).toBe('mois')
    expect(document.querySelector<HTMLInputElement>('input[name="mois"]')?.value).toBe('2026-12')
    expect(document.querySelector('.par-agenda__totals')).toBe(null)
  })

  it('one entry per day, kind and fund: their sum, the clients counted and read', async () => {
    await render({ vue: 'mois', mois: '2026-12' })
    const entries = [...document.querySelectorAll('.iv-month__event')]
    expect(entries.length).toBe(1)
    expect(text(entries[0]?.querySelector('.iv-month__count'))).toBe('2')
    expect(text(entries[0]?.querySelector('.iv-sr'))).toBe(
      'Distribution, 6 100,00 €, Cap Innovation 2018, 2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 €, 15 décembre 2026',
    )
    // The rows stay one per client.
    expect(document.querySelectorAll('.iv-month__list .iv-event').length).toBe(2)
    expect(text(document.querySelector('.iv-month__summary'))).toBe(
      'En décembre 2026 : 6 100,00 € à recevoir · 0,00 € à verser',
    )
  })

  it('ends on the next date when one follows, else on the horizon read', async () => {
    await render({ vue: 'mois', mois: '2026-12' })
    expect(text(document.querySelector('.iv-month__end'))).toBe(
      'Aucune autre échéance annoncée pour vos clients d’ici au 28/02/2027.',
    )
    act(() => root?.unmount())
    calendar.mockImplementation(() => ({
      status: 200,
      body: {
        items: [...DECEMBER, item('c', '2027-01-20', 'Camille Vasseur', 10_000)],
        next: null,
      },
    }))
    await render({ vue: 'mois', mois: '2026-12' })
    expect(document.querySelector('.iv-month__end')).toBe(null)
    expect(text(document.querySelector('.iv-month__next'))).toBe(
      'Échéance suivante : le 20 janvier 2027. Voir janvier 2027',
    )
    // January's date is not December's.
    expect(document.querySelectorAll('.iv-month__list .iv-event').length).toBe(2)
    expect(text(document.querySelector('.iv-month__summary'))).toBe(
      'En décembre 2026 : 6 100,00 € à recevoir · 0,00 € à verser',
    )
    // One client is read with her amount, as several are (D0 v107).
    act(() => root?.unmount())
    await render({ vue: 'mois', mois: '2027-01' })
    expect(text(document.querySelector('.iv-month__event .iv-sr'))).toBe(
      'Distribution, 100,00 €, Cap Innovation 2018, 1 client : Camille Vasseur 100,00 €, 20 janvier 2027',
    )
  })

  it('opens on the current month; a month past the period looks three months after it', async () => {
    await render({ vue: 'mois' })
    expect(asked()).toMatchObject({ from: '2026-11-01', to: '2027-02-28' })
    act(() => root?.unmount())
    calendar.mock.calls.length = 0
    await render({ vue: 'mois', mois: '2027-03' })
    expect(asked()).toMatchObject({ from: '2027-03-01', to: '2027-06-30' })
  })

  it('keeps the view of the session; the address wins', async () => {
    kept.view = 'mois'
    await render()
    expect(document.querySelector('.iv-month') !== null).toBe(true)
    act(() => root?.unmount())
    await render({ vue: 'liste' })
    expect(document.querySelector('.iv-month')).toBe(null)
    expect(document.querySelector('[name="periode"]') !== null).toBe(true)
  })

  it('the month’s line: a month over says what came; the current one, what is still to come', async () => {
    const at = (key: string, date: string, amount: number, status = 'to_receive') => ({
      ...item(key, date, 'Camille Vasseur', amount),
      status,
    })
    calendar.mockImplementation(() => ({
      status: 200,
      body: {
        items: [
          at('o', '2026-10-15', 500_000, 'received'),
          at('n1', '2026-11-10', 300_000, 'received'),
          at('n2', '2026-11-30', 100_000),
        ],
        next: null,
      },
    }))
    await render({ vue: 'mois', mois: '2026-11' })
    // The 10th was received before today, the 27th: not « à recevoir ».
    expect(text(document.querySelector('.iv-month__summary'))).toBe(
      'En novembre 2026 : 1 000,00 € à recevoir · 0,00 € à verser',
    )
    act(() => root?.unmount())
    await render({ vue: 'mois', mois: '2026-10' })
    expect(text(document.querySelector('.iv-month__summary'))).toBe(
      'En octobre 2026 : 5 000,00 € reçus · 0,00 € versés',
    )
  })

  it('« Échéance suivante »: the first date after the month, never a cancelled one', async () => {
    calendar.mockImplementation(() => ({
      status: 200,
      body: {
        items: [
          ...DECEMBER,
          { ...item('x', '2027-01-05', 'Camille Vasseur', 10_000), status: 'cancelled' },
          item('z', '2027-01-25', 'Camille Vasseur', 10_000),
          item('y', '2027-01-22', 'Léonie Barthès', 10_000),
        ],
        next: null,
      },
    }))
    await render({ vue: 'mois', mois: '2026-12' })
    expect(text(document.querySelector('.iv-month__next'))).toBe(
      'Échéance suivante : le 22 janvier 2027. Voir janvier 2027',
    )
  })

  it('the view shown goes with every filter; a chosen client stays chosen in any month', async () => {
    await render()
    expect(document.querySelector<HTMLInputElement>('input[name="vue"]')?.value).toBe('liste')
    act(() => root?.unmount())
    holders.set('h-zoe', {
      id: 'h-zoe',
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Zoé', lastName: 'Marchal' },
      organisation: null,
    })
    await render({ vue: 'mois', mois: '2027-03', client: 'h-zoe' })
    const client = document.querySelector<HTMLSelectElement>('select[name="client"]')
    expect(client?.value).toBe('h-zoe')
    expect([...(client?.options ?? [])].some((o) => o.text === 'Zoé Marchal')).toBe(true)
  })

  it('offers the scope’s clients and the firm’s advisers, whatever the month’s dates', async () => {
    book.items = [
      line('h-antoine', 'Antoine Mercadier', ['u-julien', 'Julien Abadie']),
      line('h-ines', 'Inès Kervella', ['u-nadia', 'Nadia Ferrand']),
    ]
    await render({ vue: 'mois', mois: '2026-12' })
    // « Mes clients »: his clients, with no date this month too; a colleague's are not his.
    expect(options('client')).toEqual([
      'Tous',
      'Antoine Mercadier',
      'Camille Vasseur',
      'Léonie Barthès',
    ])
    expect(options('conseiller')).toEqual(['Tous', 'Julien Abadie', 'Nadia Ferrand'])
  })

  it('a chosen adviser: « Client » offers that adviser’s clients, not the firm’s', async () => {
    book.items = [
      line('h-antoine', 'Antoine Mercadier', ['u-julien', 'Julien Abadie']),
      line('h-ines', 'Inès Kervella', ['u-nadia', 'Nadia Ferrand']),
    ]
    await render({ vue: 'mois', mois: '2026-12', conseiller: 'u-nadia' })
    const clients = options('client')
    expect(clients.includes('Inès Kervella')).toBe(true)
    expect(clients.includes('Antoine Mercadier')).toBe(false)
  })

  it('a chosen fund or adviser with no date in the month stays chosen and named', async () => {
    calendar.mockImplementation(() => ({ status: 200, body: { items: [], next: null } }))
    firm.catalogue = [{ id: 'f-vce3', name: '1vest Capital Europe 3', heldByClients: false }]
    // An adviser who refers no client is named by the firm's team.
    firm.team = [{ userId: 'u-paul', name: 'Paul Lenoir' }]
    await render({ vue: 'mois', mois: '2027-03', fonds: 'f-vce3', conseiller: 'u-paul' })
    const fund = document.querySelector<HTMLSelectElement>('select[name="fonds"]')
    expect(fund?.value).toBe('f-vce3')
    expect(options('fonds').includes('1vest Capital Europe 3')).toBe(true)
    const adviser = document.querySelector<HTMLSelectElement>('select[name="conseiller"]')
    expect(adviser?.value).toBe('u-paul')
    expect(options('conseiller').includes('Paul Lenoir')).toBe(true)
  })

  it('the book failing leaves the agenda, its options from the dates', async () => {
    book.fails = true
    await render({ vue: 'mois', mois: '2026-12' })
    expect(document.querySelectorAll('.iv-month__event').length).toBe(1)
    expect(options('client')).toEqual(['Tous', 'Camille Vasseur', 'Léonie Barthès'])
  })
})

// INV-25 « Ajouter à mon agenda » (lot 7, #439 step 1c; PRD INV-27: « The same button on INV-25
// opens the same window »): D1 v236 `Echeance` draws it in the payment card's actions with its
// footnote, `EcheanceAppel` after the RIB, opening `CalendrierAgendaInstit`; `EcheanceAnnoncee`,
// `EcheanceRecue` and v239 `EcheanceAppelRetard` draw none.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CalendarEvent } from '@/lib/calendar'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const read = vi.hoisted(() => ({
  own: 'h-1' as string | null,
  event: null as unknown as CalendarEvent,
  today: '2026-12-02',
  device: 'pc',
  positions: [] as unknown[],
  operations: [] as unknown[],
}))

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/portefeuille/calendrier/e-1',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@1vest/portal/agenda/server', () => ({
  agendaPlace: async () => ({ base: 'https://investisseur.test', device: read.device }),
}))
vi.mock('@/lib/agenda-actions', () => ({
  openAgenda: vi.fn(async () => null),
  previewAgenda: vi.fn(async () => null),
  renewAgenda: vi.fn(),
  linkAgenda: vi.fn(),
  linkAgendaState: vi.fn(),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/lib/core', () => ({
  holderId: async () => read.own,
  api: {
    positions: async () => ({ positions: read.positions }),
    file: async () => null,
    holder: async () => null,
    operations: async () => ({ items: read.operations }),
    fund: async () => null,
  },
}))
vi.mock('@/lib/calendar', async (load) => {
  const real = await load<typeof import('@/lib/calendar')>()
  return { ...real, calendarEvent: async () => read.event, todayOf: () => read.today }
})
vi.mock('@/components/calendar-contact', () => ({ CalendarContact: () => null }))
vi.mock('@/components/lexicon', () => ({
  Term: ({ children }: { children: unknown }) => children,
}))

const { EventScreen } = await import('./event-screen')

function eventOf(over: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: 'e-1',
    kind: 'distribution',
    eventStatus: 'confirmed',
    status: 'to_receive',
    announcedOn: '2026-11-20',
    dueDate: '2026-12-15',
    example: true,
    tranche: null,
    first: false,
    cancelReason: null,
    cancelledAt: null,
    confirmedAt: '2026-11-20',
    fund: { id: 'f-1', name: '1vest Capital Europe 3', shortName: null, legalForm: null },
    holder: { id: 'h-1', name: 'Camille Vasseur' },
    amount: 155000,
    currency: 'EUR',
    perUnit: null,
    commitmentShareBp: null,
    lines: [],
    commitment: null,
    payments: [],
    holdings: [],
    notice: null,
    ...over,
  }
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.own = 'h-1'
  read.device = 'pc'
  read.positions = []
  read.operations = []
})

async function render(event: CalendarEvent, id = 'e-1', base = '/portefeuille/calendrier') {
  read.event = event
  const node = await EventScreen({ id, holderParam: undefined, base })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  await act(async () => root?.render(node))
}

const actions = () => document.querySelector('.iv-pay__actions')
const button = () =>
  [...document.querySelectorAll('.iv-pay__actions button')].find(
    (b) => b.textContent === 'Ajouter à mon agenda',
  ) as HTMLButtonElement | undefined

describe('INV-25 « Ajouter à mon agenda »', () => {
  it('a distribution to receive: the small button and its footnote, in the payment card', async () => {
    await render(eventOf({}))
    expect(button()?.classList.contains('iv-button--sm')).toBe(true)
    expect(
      actions()?.querySelector('.inv-ev__agenda')?.textContent ===
        'Fichier d’agenda sans montant ni nom de fonds.',
    ).toBe(true)
    await act(async () => button()?.click())
    // The same window as INV-27's, on the request's device.
    expect(
      document.querySelector('[role="dialog"]')?.textContent?.includes('Recommandé sur ce PC'),
    ).toBe(true)
  })

  it('a call to pay, for an LP team: no footnote, and the window holds every entity', async () => {
    read.own = null
    await render(
      eventOf({
        kind: 'capital_call',
        status: 'to_pay',
        dueDate: '2026-12-18',
        commitment: { committed: 1_000_000_00, calledBefore: 0, calledWith: 300_000_00 },
      }),
    )
    expect(button()).toBeDefined()
    expect(actions()?.querySelector('.inv-ev__agenda')).toBeNull()
    await act(async () => button()?.click())
    expect(
      document
        .querySelector('[role="dialog"]')
        ?.textContent?.includes('toutes les entités que vous suivez'),
    ).toBe(true)
  })

  it('on a phone, the button leads to the calendar’s page of it (D1 `MCalendrierAgenda`)', async () => {
    read.device = 'iphone'
    const id = '0682372d-68e7-5b40-80a5-695c8affc712'
    await render(eventOf({ id }), id)
    const link = [...document.querySelectorAll('.iv-pay__actions a')].find(
      (a) => a.textContent === 'Ajouter à mon agenda',
    )
    // The page goes back to this event.
    expect(link?.getAttribute('href')).toBe(`/portefeuille/calendrier?agenda=1&retour=${id}`)
  })

  it('announced, received or late: no button, as D1 draws them', async () => {
    for (const event of [
      eventOf({ status: 'announced', eventStatus: 'announced', amount: null }),
      eventOf({ status: 'received', eventStatus: 'paid' }),
      eventOf({ kind: 'capital_call', status: 'to_pay', dueDate: '2026-11-25' }),
    ]) {
      await render(event)
      expect(button()).toBeUndefined()
      act(() => root?.unmount())
    }
  })
})

describe('INV-25 « Voir cette position »', () => {
  const position = {
    id: 'p-1',
    fund: { id: 'f-1', status: 'investing', fundType: 'fcpr' },
    shareClass: { unitDecimals: 0 },
    unitsScaled: 100,
    nav: null,
    value: 100_000_00,
    distributed: 0,
    currency: 'EUR',
  }
  const go = () =>
    [...document.querySelectorAll('a')].find((a) => a.textContent === 'Voir cette position')

  it('her own: the position under « Portefeuille »', async () => {
    read.positions = [position]
    await render(eventOf({}))
    expect(go()?.getAttribute('href')).toBe('/portefeuille/p-1')
  })

  it('an LP team: the entity’s commitment under « Engagements », not a 404', async () => {
    read.own = null
    read.positions = [position]
    await render(
      eventOf({ holder: { id: 'h-9', name: 'SC Montclar' } }),
      'e-1',
      '/engagements/calendrier',
    )
    expect(go()?.getAttribute('href')).toBe('/engagements/h-9/f-1')
  })
})

describe('INV-25, a distribution received ahead of its day', () => {
  it('dates the payment on the day it was sent, and names the reports’ cumul, not that payment', async () => {
    read.positions = [
      {
        id: 'p-1',
        fund: { id: 'f-1', status: 'pre_liquidation', fundType: 'fcpi' },
        shareClass: { id: 'c-1', unitDecimals: 0 },
        unitsScaled: 279,
        nav: null,
        value: 1_000_00,
        distributed: 5_000_00,
        currency: 'EUR',
      },
    ]
    read.operations = [
      {
        id: 'o-2',
        type: 'distribution',
        dated: true,
        cumulative: { asOf: '2026-12-02', perUnit: '10.000000' },
      },
      {
        id: 'o-1',
        type: 'distribution',
        dated: false,
        cumulative: { asOf: '2026-06-30', perUnit: '7.500000' },
      },
    ]
    await render(
      eventOf({
        status: 'received',
        eventStatus: 'confirmed',
        dueDate: '2027-01-12',
        payments: [
          {
            id: 'pay-1',
            status: 'sent',
            direction: 'outgoing',
            reference: 'DIST-1',
            dedicatedIban: null,
            expectedAmount: 2_790_00,
            bic: null,
            receivedAt: null,
            sentAt: '2026-12-02T10:00:00Z',
          },
        ],
      }),
    )
    const text = document.body.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? ''
    expect(text.includes('Date de paiementMercredi 02/12/2026')).toBe(true)
    expect(text.includes('12/01/2027')).toBe(false)
    expect(text.includes('au rapport du 02/12/2026')).toBe(false)
    expect(text.includes('au rapport du 30/06/2026')).toBe(true)
  })
})

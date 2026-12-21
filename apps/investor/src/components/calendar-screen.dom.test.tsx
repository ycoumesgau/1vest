// INV-27 « Calendrier » with « Ajouter à mon agenda » (lot 7, #439 step 1c; D1 v236 `Calendrier`,
// `CalendrierAgendaFait`, `CalendrierInstit`): the button after « Liste | Mois », on the portal's
// configured address and the device of the request; the about box says what the feed holds.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const place = vi.hoisted(() => ({ base: 'https://investisseur.test', device: 'mac' as const }))
const read = vi.hoisted(() => ({
  holder: 'h-1' as string | null,
  holders: [{ id: 'h-1', name: 'Clara Vasseur' }],
}))

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/portefeuille/calendrier',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@1vest/portal/agenda/server', () => ({ agendaPlace: async () => place }))
vi.mock('@/lib/agenda-actions', () => ({
  openAgenda: vi.fn(),
  previewAgenda: vi.fn(),
  renewAgenda: vi.fn(),
  linkAgenda: vi.fn(),
  linkAgendaState: vi.fn(),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/lib/core', () => ({
  holderId: async () => read.holder,
  api: { positions: async () => ({ positions: [] }), holder: async () => null },
}))
vi.mock('@/lib/calendar', async (load) => {
  const real = await load<typeof import('@/lib/calendar')>()
  return {
    ...real,
    calendarPending: async () => [],
    calendarItems: async () =>
      read.holders.map((h, n) => ({
        key: `k-${n}`,
        id: `e-${n}`,
        kind: 'distribution',
        date: '2027-01-15',
        status: 'announced',
        holder: h,
        fund: { id: 'f-1', name: '1vest Capital Europe 3' },
        amount: null,
        currency: 'EUR',
        example: false,
      })),
  }
})
vi.mock('@/components/calendar-contact', () => ({ CalendarContact: () => null }))

const { CalendarScreen } = await import('./calendar-screen')

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

async function render() {
  const node = await CalendarScreen({
    params: {},
    base: '/portefeuille/calendrier',
    nav: <nav aria-label="Portefeuille" />,
  })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  await act(async () => root?.render(node))
}

describe('INV-27 « Ajouter à mon agenda »', () => {
  it('after « Liste | Mois », opening the window of the request’s device', async () => {
    await render()
    const tools = document.querySelector('.inv-cal__tools')
    const button = tools?.lastElementChild
    expect(tools?.firstElementChild?.matches('.iv-segmented')).toBe(true)
    expect(button?.textContent).toBe('Ajouter à mon agenda')
    await act(async () => (button as HTMLButtonElement).click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent?.includes('Recommandé sur ce Mac')).toBe(true)
    // A retail investor's window speaks of no entity.
    expect(dialog?.textContent?.includes('toutes les entités')).toBe(false)
  })

  it('the about box says what the subscribed calendar holds, after the amounts to confirm', async () => {
    await render()
    const about = [...document.querySelectorAll('.inv-cal__about li')].map((li) => li.textContent)
    // D1 (suite) v48: the debit's sentence follows the announced dates.
    expect(about[1]).toBe(
      'Le prélèvement d’une souscription y figure dès qu’il est prévu, à sa date.',
    )
    expect(about[3]).toBe(
      '«\u00a0Ajouter à mon agenda\u00a0» abonne votre agenda à vos échéances\u00a0: il se met à jour de lui-même. Il ne contient ni montant ni nom de fonds.',
    )
  })

  it('an LP team’s window holds every entity it follows', async () => {
    read.holder = null
    read.holders = [
      { id: 'h-1', name: 'Montclar Investissements SAS' },
      { id: 'h-2', name: 'SC Montclar Patrimoine' },
    ]
    await render()
    await act(async () =>
      (document.querySelector('.inv-cal__tools > .iv-button') as HTMLButtonElement).click(),
    )
    expect(
      document
        .querySelector('[role="dialog"]')
        ?.textContent?.includes('toutes les entités que vous suivez'),
    ).toBe(true)
  })
})

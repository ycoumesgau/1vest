import { describe, expect, it, vi } from 'vitest'

// « Ajouter à mon agenda » as a page, on a phone (lot 7, #439 step 1c): its back link names the
// calendar it came from (D1 v236 `MCalendrierAgenda`), or « Retour » to the event (INV-25).

vi.mock('@1vest/portal/agenda/server', () => ({
  agendaPlace: async () => ({ base: 'https://investisseur.test', device: 'iphone' }),
}))
vi.mock('@/lib/agenda', () => ({ AGENDA: {} }))
vi.mock('@/lib/core', () => ({ holderId: async () => 'h-1' }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { AgendaScreen } = await import('./agenda-page')

describe('the page’s back link', () => {
  it('« Calendrier » from the calendar, « Retour » from an event', async () => {
    const label = async (fromEvent: boolean) =>
      ((await AgendaScreen({ back: '/x', fromEvent })) as { props: { backLabel: string } }).props
        .backLabel
    expect(await label(false)).toBe('Calendrier')
    expect(await label(true)).toBe('Retour')
  })
})

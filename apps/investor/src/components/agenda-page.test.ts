import { describe, expect, it, vi } from 'vitest'

// « Ajouter à mon agenda » on a phone (D1 v236 `MCalendrierAgenda*`, lot 7 #439 step 1c): the
// calendar's address with `?agenda=1` is the window as a page, under Portefeuille or Engagements.

const read = vi.hoisted(() => ({ institutional: false }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@/components/agenda-page', () => ({
  AgendaScreen: (props: { back: string }) => ({ screen: 'agenda', ...props }),
}))
vi.mock('@/components/calendar-screen', () => ({
  CalendarScreen: () => ({ screen: 'calendar' }),
}))
vi.mock('@/components/portfolio-nav', () => ({ PortfolioNav: () => null }))
vi.mock('@/components/commitments-nav', () => ({ CommitmentsNav: () => null }))
vi.mock('@/lib/calendar', async (load) => ({
  ...(await load<object>()),
  institutional: async () => read.institutional,
}))

const portfolio = (await import('../app/(espace)/portefeuille/calendrier/page')).default
const commitments = (await import('../app/(espace)/engagements/calendrier/page')).default

const shown = async (page: typeof portfolio, query: Record<string, string>) => {
  const node = (await page({ searchParams: Promise.resolve(query) })) as {
    type: (p: object) => object
    props: object
  }
  return node.type(node.props)
}

describe('the calendar’s « Ajouter à mon agenda » page', () => {
  it('`?agenda=1` shows the page, back to its own calendar; anything else, the calendar', async () => {
    expect(await shown(portfolio, { agenda: '1' })).toEqual({
      screen: 'agenda',
      back: '/portefeuille/calendrier',
      fromEvent: false,
    })
    expect(await shown(portfolio, { agenda: 'x' })).toEqual({ screen: 'calendar' })
    expect(await shown(portfolio, {})).toEqual({ screen: 'calendar' })
    read.institutional = true
    expect(await shown(commitments, { agenda: '1' })).toEqual({
      screen: 'agenda',
      back: '/engagements/calendrier',
      fromEvent: false,
    })
    // An LP team's is under Engagements: sent there, the page kept.
    await expect(shown(portfolio, { agenda: '1' })).rejects.toThrow(
      'redirect /engagements/calendrier?agenda=1',
    )
  })

  it('from an event (INV-25), the page goes back to it; a `retour` that names no event is dropped', async () => {
    read.institutional = false
    const event = '0682372d-68e7-5b40-80a5-695c8affc712'
    expect(await shown(portfolio, { agenda: '1', retour: event })).toEqual({
      screen: 'agenda',
      back: `/portefeuille/calendrier/${event}`,
      fromEvent: true,
    })
    for (const retour of ['//evil.test', '../profil', `${event}/x`, 'e-1'])
      expect(await shown(portfolio, { agenda: '1', retour })).toEqual({
        screen: 'agenda',
        back: '/portefeuille/calendrier',
        fromEvent: false,
      })
  })
})

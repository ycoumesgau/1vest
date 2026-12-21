import { redirect } from 'next/navigation'
import { AgendaScreen } from '@/components/agenda-page'
import { CalendarScreen } from '@/components/calendar-screen'
import { PortfolioNav } from '@/components/portfolio-nav'
import {
  AGENDA_PAGE,
  agendaBack,
  COMMITMENTS_CALENDAR,
  institutional,
  PORTFOLIO_CALENDAR,
  queryOf,
} from '@/lib/calendar'
import './calendar.css'

/**
 * INV-27 « Calendrier », the third tab of Portefeuille for a retail investor (PRD 9.3, decided on
 * 28 November 2026). An LP team's is a tab of Engagements: it is sent there, filters kept.
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  if (await institutional()) redirect(`${COMMITMENTS_CALENDAR}${queryOf(params)}`)
  // « Ajouter à mon agenda » on a phone, a page of its own (D1 v236 `MCalendrierAgenda`).
  if (params.agenda === AGENDA_PAGE)
    return <AgendaScreen {...agendaBack(PORTFOLIO_CALENDAR, params.retour)} />
  return (
    <CalendarScreen
      params={params}
      base={PORTFOLIO_CALENDAR}
      nav={<PortfolioNav current="calendar" />}
    />
  )
}

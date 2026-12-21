import { redirect } from 'next/navigation'
import { AgendaScreen } from '@/components/agenda-page'
import { CalendarScreen } from '@/components/calendar-screen'
import { CommitmentsNav } from '@/components/commitments-nav'
import {
  AGENDA_PAGE,
  agendaBack,
  COMMITMENTS_CALENDAR,
  institutional,
  PORTFOLIO_CALENDAR,
  queryOf,
} from '@/lib/calendar'
import '../../portefeuille/calendrier/calendar.css'

/**
 * INV-27 « Calendrier » of an LP team, a tab of Engagements (PRD 9.3, decided on 28 November
 * 2026; D1 v236 `CalendrierInstit`). A retail investor's is under Portefeuille: sent there.
 */
export default async function CommitmentsCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  if (!(await institutional())) redirect(`${PORTFOLIO_CALENDAR}${queryOf(params)}`)
  // « Ajouter à mon agenda » on a phone, a page of its own (D1 v236 `MCalendrierAgenda`).
  if (params.agenda === AGENDA_PAGE)
    return <AgendaScreen {...agendaBack(COMMITMENTS_CALENDAR, params.retour)} />
  return (
    <CalendarScreen
      params={params}
      base={COMMITMENTS_CALENDAR}
      nav={<CommitmentsNav current="calendar" />}
    />
  )
}

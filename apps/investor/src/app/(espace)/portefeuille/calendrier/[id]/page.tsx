import { redirect } from 'next/navigation'
import { EventScreen } from '@/components/event-screen'
import { COMMITMENTS_CALENDAR, institutional, PORTFOLIO_CALENDAR, queryOf } from '@/lib/calendar'
import '../calendar.css'

/** INV-25 under Portefeuille; an LP team's is under Engagements (PRD 9.3). */
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  if (await institutional()) redirect(`${COMMITMENTS_CALENDAR}/${id}${queryOf(query)}`)
  const holder = typeof query.titulaire === 'string' ? query.titulaire : undefined
  return <EventScreen id={id} holderParam={holder} base={PORTFOLIO_CALENDAR} />
}

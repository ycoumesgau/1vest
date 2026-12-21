import { redirect } from 'next/navigation'
import { EventScreen } from '@/components/event-screen'
import { COMMITMENTS_CALENDAR, institutional, PORTFOLIO_CALENDAR, queryOf } from '@/lib/calendar'
import '../../../portefeuille/calendrier/calendar.css'

/** INV-25 for an LP team, under Engagements (PRD 9.3; D1 `EcheanceAppel`: « Engagements › Calendrier »). */
export default async function CommitmentEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  if (!(await institutional())) redirect(`${PORTFOLIO_CALENDAR}/${id}${queryOf(query)}`)
  const holder = typeof query.titulaire === 'string' ? query.titulaire : undefined
  return <EventScreen id={id} holderParam={holder} base={COMMITMENTS_CALENDAR} />
}

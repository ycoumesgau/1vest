import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { NextResponse } from 'next/server'
import { bo } from '../../../../lib/core'
import { parisToday } from '../../../../lib/events'
import { PERIODS, type Period, periodDays } from '../../../../lib/steering'

export const dynamic = 'force-dynamic'

/**
 * BO-12 « Exporter la liste »: the orders behind the figures of the period, fund and channel the
 * page shows, as `core` writes them, in the reader's language. Signed out, the sign-in; any
 * other refusal, the page.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const asked = params.get('periode') ?? ''
  const period = (PERIODS as readonly string[]).includes(asked) ? (asked as Period) : 'mois'
  const { from, to } = periodDays(period, parisToday())
  const query: Record<string, string> = { from, to, locale: await localeOf('backoffice') }
  const fund = params.get('fonds')
  const channel = params.get('canal')
  if (fund) query.fundId = fund
  if (channel) query.channel = channel
  let answer: Response
  try {
    answer = await bo.steeringSheet(query)
  } catch {
    answer = new Response(null, { status: 503 })
  }
  if (answer.status === 401) return NextResponse.redirect(new URL(PATHS.signIn, request.url), 303)
  if (answer.status !== 200) {
    // Back to the page as it was, with its message.
    const back = new URLSearchParams({ periode: period, erreur: 'export' })
    if (fund) back.set('fonds', fund)
    if (channel) back.set('canal', channel)
    return NextResponse.redirect(new URL(`/pilotage?${back.toString()}`, request.url), 303)
  }
  return new NextResponse(await answer.arrayBuffer(), {
    headers: {
      'content-type': answer.headers.get('content-type') ?? 'text/csv; charset=utf-8',
      'content-disposition': answer.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'private, no-store',
    },
  })
}

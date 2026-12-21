'use server'

import { cookies } from 'next/headers'
import { AGENDA_VIEW_COOKIE } from '../../../lib/agenda-month'

/**
 * « Affichage »: « Liste » or « Mois », kept the time of the session (a cookie without an
 * expiry, on the agenda's path only), so that coming back to the agenda opens the view left.
 */
export async function rememberView(view: 'list' | 'month'): Promise<void> {
  const jar = await cookies()
  jar.set(AGENDA_VIEW_COOKIE, view === 'month' ? 'mois' : 'liste', {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/agenda',
  })
}

'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { write } from '../../../../lib/core'

/**
 * « Lancer le criblage » (D3 v172 `BO-44-relancer`, `BO-44-etats` states 3 to 6): `core` screens
 * the holder now (`POST /v1/backoffice/screening-runs`, compliance's `screening.decide`). Done,
 * the drawer reads its result back by the run's time (`?criblage=`); the provider silent or in
 * error or its day's queries spent (`quota`), it says so and keeps the holder for « Réessayer »
 * (`?echec=`).
 */
const HOME = '/conformite/criblage'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function relaunch(form: FormData) {
  const value = form.get('holderId')
  const holderId = typeof value === 'string' ? value.trim() : ''
  if (!UUID.test(holderId)) redirect(`${HOME}?relancer=1`)
  const answer = await write<{ ranAt?: string; reason?: string }>('screening-runs', { holderId })
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(HOME)
  const drawer = `${HOME}?relancer=1&titulaire=${holderId}`
  if (answer.status === 201 && answer.body.ranAt) {
    redirect(`${drawer}&criblage=${encodeURIComponent(answer.body.ranAt)}`)
  }
  if (answer.status === 503) {
    const reason = answer.body.reason
    redirect(
      `${drawer}&echec=${reason === 'timeout' || reason === 'quota' ? reason : 'unavailable'}`,
    )
  }
  redirect(
    `${HOME}?erreur=${answer.status === 404 || answer.status === 403 ? 'notfound' : 'failed'}`,
  )
}

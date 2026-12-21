'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { bo, write } from '../../../../lib/core'
import {
  delayRows,
  mergeDelays,
  REQUEST_DUE,
  readDelays,
  readRequestDue,
  TASK_DELAYS,
} from '../../../../lib/delays'
import { readSpotSettings, SPOT_SETTINGS } from '../../../../lib/spot-check-settings'

const BACK = '/administration/parametres/file-de-travail'

/**
 * « Enregistrer » of BO-94 « File de travail »: every row's delay and alert, as one value of
 * `work.task_delays`. The rows are `core`'s own, read again: a form never adds a kind or changes
 * its role, and a kind or a field the page does not show is saved as it was. `core` checks the value and logs the change with its author.
 */
export async function saveDelays(form: FormData) {
  const current = (await bo.parameters())?.find((p) => p.key === TASK_DELAYS)
  if (!current) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const field = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim() : ''
  }
  const read = readDelays(delayRows(current.value), field)
  if ('error' in read) redirect(withParam(BACK, 'erreur', `invalid.delays.${read.error}`))
  const answer = await write(
    `parameters/${encodeURIComponent(TASK_DELAYS)}`,
    { value: mergeDelays(current.value, read.value) },
    'PUT',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  redirect(withParam(BACK, error ? 'erreur' : 'fait', error ?? 'parameter.saved'))
}

/**
 * « Enregistrer » of « Échéance d'une demande » (D3 v209 `BO-94-file-demande`, #972): the default
 * delay of a request, a whole number of days from 1 to 365, checked here as D3 says it, then by
 * `core`, which logs the change with its author.
 */
export async function saveRequestDue(form: FormData) {
  const typed = form.get('request_due')
  const read = readRequestDue(typeof typed === 'string' ? typed : '')
  if ('error' in read) redirect(`${withParam(BACK, 'erreur', `invalid.${read.error}`)}#bo94-due`)
  const answer = await write(
    `parameters/${encodeURIComponent(REQUEST_DUE)}`,
    { value: read.value },
    'PUT',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  redirect(withParam(BACK, error ? 'erreur' : 'fait', error ?? 'parameter.saved'))
}

const SPOT_BACK = '/administration/parametres/remuneration'

/**
 * « Enregistrer » of « Contrôle par sondage de l'attestation annuelle » (D3 v202
 * `BO-94-remuneration`): the three fields as one value of `remuneration.spot_check`. The page
 * checks them before it sends; here they are read again, and `core` checks them once more.
 */
export async function saveSpotSettings(form: FormData) {
  const field = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value : ''
  }
  const read = readSpotSettings(field)
  if ('errors' in read) {
    const [first] = Object.entries(read.errors)
    redirect(withParam(SPOT_BACK, 'erreur', `invalid.${first?.[0]}.${first?.[1]}`))
  }
  const answer = await write(
    `parameters/${encodeURIComponent(SPOT_SETTINGS)}`,
    { value: read.value },
    'PUT',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  redirect(withParam(SPOT_BACK, error ? 'erreur' : 'fait', error ?? 'spot_settings.saved'))
}

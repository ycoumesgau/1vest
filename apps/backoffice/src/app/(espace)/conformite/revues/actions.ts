'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome } from '../../../../lib/answers'
import { write } from '../../../../lib/core'
import { ownPath } from '../../../../lib/paths'
import type { CampaignSkip } from '../../../../lib/reviews'

/**
 * BO-45's writes (#574): « Restreindre les nouvelles opérations », « Lever la restriction » and
 * « Lancer une campagne ». `core` decides every right (compliance's `file.decide`) and every rule;
 * the page says its answer: a toast named by `?fait=` and `?pour=`, or `?erreur=`.
 */
const HOME = '/conformite/revues'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** The page's address without an earlier answer, panel or dialog. */
function clean(path: string) {
  const [base = HOME, query = ''] = path.split('?')
  const params = new URLSearchParams(query)
  for (const k of [
    'fait',
    'erreur',
    'envoyes',
    'ecartes',
    'pour',
    'decider',
    'lever',
    'campagne',
    'choix',
  ])
    params.delete(k)
  return { base, params }
}

/** The page with its answer (`?fait=` or `?erreur=`), the panel's file kept when it stays open. */
const answered = (base: string, params: URLSearchParams, key: 'fait' | 'erreur', value: string) => {
  params.set(key, value)
  return `${base}?${params}`
}

async function refused(answer: { status: number; body: Record<string, unknown> }) {
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  return outcome(answer.status, answer.body)
}

/**
 * « Restreindre les nouvelles opérations » or « Lever la restriction », with its reason. Done,
 * the panel moves to the next file of the list, or closes when there is none (D3 v172 state 2);
 * refused, it stays open on the same file with what `core` said.
 */
export async function decideRestriction(form: FormData) {
  const { base, params } = clean(ownPath(text(form, 'back'), HOME))
  const file = text(form, 'file')
  const lift = text(form, 'decision') === 'lift'
  const answer = await write(
    `files/${encodeURIComponent(file)}/actions/${lift ? 'lift_restriction' : 'restrict'}`,
    { reason: text(form, 'reason') },
  )
  const error = await refused(answer)
  if (error) {
    params.set(lift ? 'lever' : 'decider', file)
    redirect(answered(base, params, 'erreur', error))
  }
  const [nextKey, nextId] = text(form, 'next').split('=')
  if ((nextKey === 'decider' || nextKey === 'lever') && nextId && UUID.test(nextId))
    params.set(nextKey, nextId)
  if (UUID.test(file)) params.set('pour', file)
  redirect(answered(base, params, 'fait', lift ? 'file.lift_restriction' : 'file.restrict'))
}

/** « Envoyer n demandes »: the files of the campaign's dialog, sent to `core` at once. */
export async function launchCampaign(form: FormData) {
  const { base, params } = clean(ownPath(text(form, 'back'), HOME))
  const fileIds = form.getAll('file').filter((v): v is string => typeof v === 'string')
  const answer = await write<{ opened?: string[]; reminded?: string[]; skipped?: CampaignSkip[] }>(
    'file-reviews/campaign',
    { fileIds },
  )
  const error = await refused(answer)
  if (error) redirect(answered(base, params, 'erreur', error))
  // Whom the requests went to, and the files left aside with why (at most a page of each).
  const sent = [...(answer.body.opened ?? []), ...(answer.body.reminded ?? [])].slice(0, 50)
  if (sent.length) params.set('envoyes', sent.join(','))
  const skipped = (answer.body.skipped ?? []).slice(0, 50)
  if (skipped.length) params.set('ecartes', skipped.map((s) => `${s.fileId}~${s.reason}`).join(','))
  redirect(answered(base, params, 'fait', 'reviews.campaign'))
}

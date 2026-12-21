'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'
import { dayOfInput } from '../../../../lib/events'
import { closingOfInput, MAJORITIES, type Majority } from '../../../../lib/votes'

/**
 * BO-82's writes on an assembly's vote (D3 v145 `BO-82-resolutions`; v228 `BO-82-vote-etats`,
 * #1199): add, change, remove and put back a resolution, « Ouvrir le vote ». `core` decides every
 * right and rule; a form's refusal comes back beside its fields, each under its own.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v)
const detail = (id: string) => `/operations/echeances/${encodeURIComponent(id)}`

/**
 * A form's answer: the fields `core` refused (`title: 'required'`), or a code for the form. A
 * refusal carries back what was typed: React empties a form after its action, and the fields
 * would otherwise lose it, the error then naming a value no longer there.
 */
export type VoteFormState = {
  fields?: Record<string, string>
  error?: string
  done?: number
  values?: Record<string, string>
} | null

const typedOf = (form: FormData, names: string[]) =>
  Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? '')]))

function refusedOf(status: number, body: { error?: string; fields?: Record<string, string> }) {
  if (status === 401) redirect(PATHS.signIn)
  if (status === 400 && body.error === 'invalid' && body.fields) return { fields: body.fields }
  const error = outcome(status, body)
  return error ? { error } : null
}

function resolutionOf(form: FormData) {
  const majority = text(form, 'majority')
  return {
    title: text(form, 'title'),
    text: text(form, 'text'),
    majority: (MAJORITIES as readonly string[]).includes(majority) ? (majority as Majority) : '',
  }
}

/** « Ajouter la résolution »: the form empties itself once `core` took it (`done` changes). */
export async function addResolutionAction(
  previous: VoteFormState,
  form: FormData,
): Promise<VoteFormState> {
  const id = text(form, 'event')
  if (!isId(id)) return { error: 'invalid' }
  const answer = await write(
    `fund-events/${encodeURIComponent(id)}/resolutions`,
    resolutionOf(form),
  )
  const refused = refusedOf(answer.status, answer.body)
  if (refused) return { ...refused, values: typedOf(form, ['title', 'text', 'majority']) }
  revalidatePath(detail(id))
  return { done: (previous?.done ?? 0) + 1 }
}

/** « Modifier », then « Enregistrer »: the row closes once `core` took it. */
export async function updateResolutionAction(
  previous: VoteFormState,
  form: FormData,
): Promise<VoteFormState> {
  const id = text(form, 'event')
  const resolution = text(form, 'resolution')
  if (!isId(id) || !isId(resolution)) return { error: 'invalid' }
  const answer = await write(
    `fund-events/${encodeURIComponent(id)}/resolutions/${encodeURIComponent(resolution)}`,
    resolutionOf(form),
    'PATCH',
  )
  const refused = refusedOf(answer.status, answer.body)
  if (refused) return { ...refused, values: typedOf(form, ['title', 'text', 'majority']) }
  revalidatePath(detail(id))
  return { done: (previous?.done ?? 0) + 1 }
}

export type Removed = { rank: number; title: string; text: string; majority: Majority }

/** « Retirer », no confirmation (D3 v228 2): what « Rétablir » puts back, or a code. */
export async function removeResolutionAction(
  eventId: string,
  resolutionId: string,
): Promise<{ removed: Removed } | { error: string }> {
  if (!isId(eventId) || !isId(resolutionId)) return { error: 'invalid' }
  const answer = await write<Partial<Removed>>(
    `fund-events/${encodeURIComponent(eventId)}/resolutions/${encodeURIComponent(resolutionId)}`,
    {},
    'DELETE',
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error || typeof answer.body.rank !== 'number') return { error: error ?? 'failed' }
  revalidatePath(detail(eventId))
  return { removed: answer.body as Removed }
}

/** « Rétablir »: the same resolution, back at its number. */
export async function restoreResolutionAction(
  eventId: string,
  removed: Removed,
): Promise<{ error: string } | null> {
  if (!isId(eventId)) return { error: 'invalid' }
  const answer = await write(`fund-events/${encodeURIComponent(eventId)}/resolutions`, {
    title: removed.title,
    text: removed.text,
    majority: removed.majority,
    rank: removed.rank,
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return { error }
  revalidatePath(detail(eventId))
  return null
}

/**
 * « Ouvrir le vote »: the opening day (« JJ/MM/AAAA ») and the closing time (« JJ/MM/AAAA,
 * HH:MM », Paris). A refusal of a field comes back under it, the button staying active.
 */
export async function openVoteAction(_: VoteFormState, form: FormData): Promise<VoteFormState> {
  const id = text(form, 'event')
  if (!isId(id)) return { error: 'invalid' }
  const opensOn = dayOfInput(text(form, 'opensOn'))
  const closesAt = closingOfInput(text(form, 'closesAt'))
  const typed: Record<string, string> = {}
  if (!opensOn) typed.opensOn = text(form, 'opensOn') ? 'invalid' : 'required'
  if (!closesAt) typed.closesAt = text(form, 'closesAt') ? 'invalid' : 'required'
  const values = typedOf(form, ['opensOn', 'closesAt'])
  if (Object.keys(typed).length > 0) return { fields: typed, values }
  const answer = await write(`fund-events/${encodeURIComponent(id)}/vote/open`, {
    opensOn,
    closesAt,
  })
  const refused = refusedOf(answer.status, answer.body)
  if (refused) return { ...refused, values }
  revalidatePath('/', 'layout')
  // A later opening day programs the vote: the holders are told that day, not now.
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  redirect(
    withParam(detail(id), 'fait', opensOn && opensOn > today ? 'vote.programmed' : 'vote.opened'),
  )
}

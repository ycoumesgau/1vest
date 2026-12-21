'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../../lib/answers'
import {
  COUNTRIES,
  countriesOf,
  type Durations,
  durationEdits,
  durationsOf,
  isEffect,
  isFactor,
  listEdits,
  READ_ERROR,
  RESCREEN_DAYS,
  REVIEW_YEARS,
  RISK_GRID,
  readDurations,
  SECTORS,
  sameList,
  sectorsOf,
} from '../../../../../lib/compliance-params'
import { bo, write } from '../../../../../lib/core'

const BACK = '/administration/parametres/conformite'

const text = (form: FormData, name: string) => {
  const v = form.get(name)
  return typeof v === 'string' ? v : ''
}

/** The values `core` holds now: a form never saves on what the page read before. */
async function held(key: string) {
  return (await bo.parameters())?.find((p) => p.key === key)?.value
}

/** One `PUT parameters/{key}`; `core` checks the value and logs the change with its author. */
async function put(key: string, value: unknown, done: string) {
  const answer = await write(`parameters/${encodeURIComponent(key)}`, { value }, 'PUT')
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  if (error) redirect(withParam(BACK, 'erreur', error))
  if (done) redirect(withParam(BACK, 'fait', done))
}

/**
 * « Enregistrer » of « Durées de revue et de criblage » (D3 v189 state 6): the years of each
 * vigilance level and the days before an approved file is screened again. The page checks each
 * field before it sends; here they are read again. Only a field typed otherwise than the page
 * showed (`shown`) is sent, on top of what `core` holds now.
 */
export async function saveDurations(form: FormData) {
  const years = await held(REVIEW_YEARS)
  const now = durationsOf(years, await held(RESCREEN_DAYS))
  if (!now) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const typed = readDurations((name) => text(form, name))
  if ('errors' in typed) redirect(withParam(BACK, 'erreur', READ_ERROR))
  let shown: Durations | null = null
  try {
    const page = JSON.parse(text(form, 'shown')) as { years?: unknown; rescreen?: unknown }
    shown = durationsOf(page.years, page.rescreen)
  } catch {
    shown = null
  }
  const next = durationEdits(shown ?? now, typed.value, now)
  if (JSON.stringify(next.years) !== JSON.stringify(now.years)) {
    await put(REVIEW_YEARS, { ...(years as object), ...next.years }, '')
  }
  if (next.rescreen !== now.rescreen) await put(RESCREEN_DAYS, next.rescreen, '')
  redirect(withParam(BACK, 'fait', 'durations.saved'))
}

/** « Modifier un facteur » (D3 v189 `BO-94-facteur`): one factor's effect, the rest as held. */
export async function saveFactor(form: FormData) {
  const factor = text(form, 'factor')
  const effect = text(form, 'effect')
  const grid = await held(RISK_GRID)
  if (!isFactor(factor) || !isEffect(effect) || !grid) {
    redirect(withParam(BACK, 'erreur', 'unavailable'))
  }
  // The effect it already has: nothing to change, nothing to log; the panel closes.
  if ((grid as Record<string, unknown>)[factor] === effect) redirect(BACK)
  await put(RISK_GRID, { ...(grid as object), [factor]: effect }, 'factor.saved')
}

/** The JSON list a form posted under `name`, read by `read`, or null. */
function posted<T>(form: FormData, name: string, read: (v: unknown) => T | null): T | null {
  try {
    return read(JSON.parse(text(form, name)))
  } catch {
    return null
  }
}

/**
 * « Pays à risque » (D3 v189 `BO-94-pays`): the list as the panel leaves it, read as codes, and
 * applied over what `core` holds now (`listEdits`); unchanged, nothing is sent.
 */
export async function saveCountries(form: FormData) {
  const list = posted(form, 'codes', countriesOf)
  const now = countriesOf(await held(COUNTRIES))
  if (!list || !now) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const next = listEdits(posted(form, 'shown', countriesOf) ?? now, list, now)
  if (sameList(next, now)) redirect(BACK)
  await put(COUNTRIES, next, 'countries.saved')
}

/**
 * « Secteurs à risque » (D3 v189 `BO-94-secteurs`): the codes ticked, among those `core` holds,
 * applied over what it holds now as the countries are; the sectors offered to the client do not
 * change here. Unchanged, nothing is sent.
 */
export async function saveSectors(form: FormData) {
  const now = sectorsOf(await held(SECTORS))
  if (!now) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const ticked = form.getAll('risk').filter((v): v is string => typeof v === 'string')
  const shown = posted(form, 'shown', (v) => (Array.isArray(v) ? v.map(String) : null))
  const atRisk = listEdits(shown ?? now.atRisk, ticked, now.atRisk).filter((c) =>
    now.codes.includes(c),
  )
  if (sameList(atRisk, now.atRisk)) redirect(BACK)
  await put(SECTORS, { codes: now.codes, atRisk }, 'sectors.saved')
}

'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../../lib/answers'
import { write } from '../../../../../lib/core'
import { holdingBody, isoDay } from '../../../../../lib/holdings'
import { ownPath } from '../../../../../lib/paths'

/**
 * BO-63's writes (#437, step 2): « Enregistrer » on a line, « Ajouter la participation » on a
 * fund, « Supprimer la ligne » on a line added by hand (D3 v154). Each posts to `core`, which
 * checks and logs it, then comes back to the table with what happened (`?fait=` or `?erreur=`),
 * the panel kept open on an error.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

async function done(
  answer: { status: number; body: Parameters<typeof outcome>[1] },
  back: string,
  list: string,
  ok: string,
  /** Where a success leads, when not the bare list. */
  to = list,
) {
  const error = outcome(answer.status, answer.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(list)
  if (error) redirect(withParam(back, 'erreur', error))
  redirect(withParam(to, 'fait', ok))
}

export async function correctHoldingAction(form: FormData) {
  const fund = text(form, 'fund')
  const line = text(form, 'line')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const back = withParam(list, 'ligne', line)
  const answer = await write(
    `holdings/${encodeURIComponent(line)}`,
    holdingBody((n) => text(form, n)),
    'PATCH',
  )
  await done(answer, back, list, 'holding.corrected')
}

export async function addHoldingAction(form: FormData) {
  const fund = text(form, 'fund')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const back = withParam(list, 'ajouter', '1')
  const answer = await write(
    `funds/${encodeURIComponent(fund)}/holdings`,
    holdingBody((n) => text(form, n)),
    'POST',
  )
  await done(answer, back, list, 'holding.added')
}

/**
 * « Supprimer la ligne » (D3 v154): `core` refuses an imported line (409). The date's last line
 * comes back with its date (`&date=`), for the banner to say the list shows the previous one.
 */
export async function deleteHoldingAction(form: FormData) {
  const fund = text(form, 'fund')
  const line = text(form, 'line')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const back = withParam(list, 'ligne', line)
  const day = isoDay(text(form, 'asOf'))
  const last = text(form, 'last') === '1' && day !== null
  const answer = await write(`holdings/${encodeURIComponent(line)}`, {}, 'DELETE')
  await done(
    answer,
    // A refusal says, in the line's panel, that it was the deletion (D3 v155, 5).
    withParam(back, 'refus', 'supprimer'),
    list,
    last ? 'holding.deleted.last' : 'holding.deleted',
    last ? withParam(list, 'date', day) : list,
  )
}

/**
 * « Lire le document » (D3 v151): `core` starts the reading of the report chosen, and the import
 * page shows it running; a refusal comes back to the choice with its reason.
 */
export async function startImportAction(form: FormData) {
  const fund = text(form, 'fund')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const page = `${list}/import`
  const answer = await write(`funds/${encodeURIComponent(fund)}/holdings/imports`, {
    documentId: text(form, 'document'),
  })
  // The day's readings spent (429): the choice says so itself, and shuts « Lire le document »
  // (D3 v157, 4); nothing to add over it.
  const error = answer.status === 429 ? null : outcome(answer.status, answer.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(list)
  // The page shows the reading running; nothing to say over it.
  redirect(error ? withParam(page, 'erreur', error) : page)
}

/**
 * « Garder les N lignes » (D3 v151): the lines read replace those of their date, and the list
 * says how many were kept, and at what date (D3 v151, 4). The basis the person checked goes with
 * it (D3 v158); none chosen, `core` keeps the one read, or refuses weights without one.
 */
export async function keepImportAction(form: FormData) {
  const fund = text(form, 'fund')
  const reading = text(form, 'reading')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const page = `${list}/import`
  const answer = await write<{ kept?: number; asOf?: string }>(
    `funds/${encodeURIComponent(fund)}/holdings/imports/${encodeURIComponent(reading)}/keep`,
    text(form, 'basis') ? { basis: text(form, 'basis') } : {},
  )
  const kept = answer.body.kept
  const day = isoDay(answer.body.asOf ?? '')
  const to =
    typeof kept === 'number' && day
      ? withParam(withParam(list, 'n', String(kept)), 'date', day)
      : list
  await done(answer, page, list, 'holding.imported', to)
}

/**
 * « Abandonner l'import », « Choisir un autre document », « Revenir aux participations » (D3
 * v151): the lines read are dropped, then the list or the choice of a document.
 */
export async function abandonImportAction(form: FormData) {
  const fund = text(form, 'fund')
  const reading = text(form, 'reading')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const page = `${list}/import`
  const answer = await write(
    `funds/${encodeURIComponent(fund)}/holdings/imports/${encodeURIComponent(reading)}/abandon`,
  )
  const back = text(form, 'to') === 'choose' ? page : list
  const error = outcome(answer.status, answer.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(list)
  // A reading already ended leaves nothing to drop: where the person asked to go.
  if (error && error !== 'conflict.wrong_status.ended') redirect(withParam(page, 'erreur', error))
  redirect(back)
}

/**
 * « Réessayer la traduction » (D3 v151, 5): the line's French translated now; the panel shows
 * the English, or that it failed again.
 */
export async function retryTranslationAction(form: FormData) {
  const fund = text(form, 'fund')
  const line = text(form, 'line')
  const list = ownPath(`/fonds/${encodeURIComponent(fund)}/participations`)
  const back = withParam(list, 'ligne', line)
  const answer = await write<{ outcome?: string }>(
    `holdings/${encodeURIComponent(line)}/translation`,
  )
  const error = outcome(answer.status, answer.body)
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath(list)
  if (error) redirect(withParam(back, 'erreur', error))
  // The panel reads the line again: its English, or the error once more (no frame draws more).
  redirect(back)
}

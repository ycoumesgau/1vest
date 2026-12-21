'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../../lib/answers'
import { bo, write } from '../../../../../lib/core'
import {
  ID_EXTENSION,
  isTexted,
  isValidityRow,
  labelKey,
  MONTHS_ERROR,
  PROOF_MONTHS,
  READ_ERROR,
  REFUSAL_TEXTS,
  readError,
  readMonths,
  readReasonTexts,
  readShareable,
  SHAREABLE,
  SHAREABLE_MAX,
  shareableEdit,
  shareableOf,
  TAKEN,
  textsOf,
  VALIDITY,
  validityOf,
} from '../../../../../lib/refusal-params'

const BACK = '/administration/parametres/conformite'

const text = (form: FormData, name: string) => {
  const v = form.get(name)
  return typeof v === 'string' ? v : ''
}

/** The values `core` holds now: a panel never saves on what the page read before. */
async function holds() {
  const all = await bo.parameters()
  return (key: string) => all?.find((p) => p.key === key)?.value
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
 * « Modifier un motif de refus » (D3 v189 `BO-94-motif`): one reason's two texts, the others as
 * `core` holds them now. The panel checks both before it sends; here they are read again.
 * Unchanged, nothing is sent and the panel closes.
 */
export async function saveReasonText(form: FormData) {
  const reason = text(form, 'reason')
  const now = textsOf((await holds())(REFUSAL_TEXTS))
  if (!isTexted(reason) || !now) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const typed = readReasonTexts((name) => text(form, name))
  if ('errors' in typed) redirect(withParam(BACK, 'erreur', READ_ERROR))
  const was = now[reason]
  if (was.fr === typed.value.fr && was.en === typed.value.en) redirect(BACK)
  await put(REFUSAL_TEXTS, { ...now, [reason]: typed.value }, 'reason.saved')
}

/**
 * « Modifier la validité d'une pièce » (D3 v189 `BO-94-validite`, v190 state 3): a dated row's
 * months, its reason, and for the identity card the extension of decree 2013-1188. The bills'
 * months are `file.proof_max_months`, the others' `file.piece_validity`: each value is sent only
 * when it changes, on top of what `core` holds now.
 */
export async function saveValidity(form: FormData) {
  const row = text(form, 'row')
  const reason = text(form, 'motif')
  const value = await holds()
  const now = validityOf(value(PROOF_MONTHS), value(VALIDITY), value(ID_EXTENSION))
  if (!isValidityRow(row) || !isTexted(reason) || !now) {
    redirect(withParam(BACK, 'erreur', 'unavailable'))
  }
  let months: number | null = null
  if (row === 'bills' || row === 'home_insurance' || row === 'company_register_extract') {
    const typed = readMonths(text(form, 'months'))
    if ('error' in typed) redirect(withParam(BACK, 'erreur', MONTHS_ERROR))
    months = typed.value
  }
  const held = value(VALIDITY) as Record<string, unknown>
  const next = {
    ...held,
    ...(row === 'home_insurance' && months !== null ? { homeInsuranceMonths: months } : {}),
    ...(row === 'company_register_extract' && months !== null
      ? { registerExtractMonths: months }
      : {}),
    reasons: { ...now.reasons, [row]: reason },
  }
  const extension = row === 'identity' ? form.get('extension') === 'on' : now.idExtension
  const changes = {
    proof: row === 'bills' && months !== null && months !== now.months.bills,
    validity: JSON.stringify(next) !== JSON.stringify(held),
    extension: extension !== now.idExtension,
  }
  if (!changes.proof && !changes.validity && !changes.extension) redirect(BACK)
  if (changes.proof) await put(PROOF_MONTHS, months, '')
  if (changes.validity) await put(VALIDITY, next, '')
  if (changes.extension) await put(ID_EXTENSION, extension, '')
  redirect(withParam(BACK, 'fait', 'validity.saved'))
}

/**
 * « Ajouter un motif partageable », or « Modifier » one (D3 v189 `BO-94-partageable`, v190 state
 * 4): its label, taken by no other, and its two texts. The reason changed is found by the label
 * the panel showed (`was`), in the list `core` holds now; a colleague's change since stays.
 */
export async function saveShareable(form: FormData) {
  const was = text(form, 'was') || null
  const now = shareableOf((await holds())(SHAREABLE))
  if (!now) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const same = (a: string) => was !== null && labelKey(a) === labelKey(was)
  const typed = readShareable(
    (name) => text(form, name),
    now.map((r) => r.label).filter((l) => !same(l)),
  )
  if ('errors' in typed) redirect(withParam(BACK, 'erreur', readError(typed.errors)))
  const before = now.find((r) => same(r.label))
  // The reason the panel changed was removed since: nothing to change.
  if (was !== null && !before) redirect(withParam(BACK, 'erreur', 'notfound'))
  if (
    before &&
    before.label === typed.value.label &&
    before.fr === typed.value.fr &&
    before.en === typed.value.en
  ) {
    redirect(BACK)
  }
  // `core` holds 30 at most: one more is refused before it is sent.
  if (was === null && now.length >= SHAREABLE_MAX) {
    redirect(withParam(BACK, 'erreur', 'invalid.value.reasons_with_texts'))
  }
  const next = shareableEdit(now, { was, next: typed.value })
  if (!next) redirect(withParam(BACK, 'erreur', TAKEN))
  await put(SHAREABLE, next, was === null ? 'shareable.added' : 'shareable.saved')
}

/** « Retirer » a shareable reason, once confirmed (D3 v190 state 4); gone already, nothing sent. */
export async function removeShareable(form: FormData) {
  const label = text(form, 'label')
  const now = shareableOf((await holds())(SHAREABLE))
  if (!now || !label) redirect(withParam(BACK, 'erreur', 'unavailable'))
  const next = shareableEdit(now, { was: label, next: null })
  if (!next) redirect(BACK)
  await put(SHAREABLE, next, 'shareable.removed')
}

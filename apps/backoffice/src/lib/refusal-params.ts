import type { RefusalTexts } from './core'
import type { HistoryLine } from './delays'

/**
 * BO-94 « Conformité », its second part (D3 v189 `BO-94-motif`, `-validite`, `-partageable`, v190's
 * states 2 to 4; #574): the text the client reads for each reason a piece is refused for, the
 * validity of each kind of piece, and the reasons a refused file may share, as `core` holds them
 * (`compliance.refusal_texts`, `file.proof_max_months`, `file.piece_validity`,
 * `file.id_card_extension`, `compliance.shareable_reasons`) and checks them.
 */
export const REFUSAL_TEXTS = 'compliance.refusal_texts'
export const SHAREABLE = 'compliance.shareable_reasons'
export const PROOF_MONTHS = 'file.proof_max_months'
export const VALIDITY = 'file.piece_validity'
export const ID_EXTENSION = 'file.id_card_extension'

/** The longest text a client reads, the longest label compliance picks (D3 v189). */
export const TEXT_MAX = 300
export const LABEL_MAX = 60
/** A list `core` takes at most (its check). */
export const SHAREABLE_MAX = 30

/** The reasons with a text of their own, as `core` names them; « Autre » has none. */
export const TEXTED = [
  'illegible',
  'incomplete',
  'expired',
  'too_old',
  'wrong_person',
  'declaration_mismatch',
  'wrong_type',
] as const
export type Texted = (typeof TEXTED)[number]
export const isTexted = (v: unknown): v is Texted => (TEXTED as readonly unknown[]).includes(v)

/**
 * The refusal panel's codes (`REFUSAL_REASONS` of `lib/requests`, D3 v123) name two reasons
 * otherwise than `core`: each way.
 */
const PANEL: Partial<Record<Texted, string>> = {
  wrong_person: 'not_the_person',
  declaration_mismatch: 'not_as_declared',
}
export const panelReason = (r: Texted) => PANEL[r] ?? r
export const coreReason = (panel: string) =>
  (Object.entries(PANEL).find(([, p]) => p === panel)?.[0] ?? panel) as string
/** A reason's name, as the refusal panel says it (`bo.req.refuse.reason.*`). */
export const reasonKey = (r: string) => `bo.req.refuse.reason.${isTexted(r) ? panelReason(r) : r}`

export type Texts = { fr: string; en: string }

/**
 * The message a reason fills in « Refuser la pièce », as BO-94 holds it in the reader's language;
 * without the texts (`core` unreachable), the default the interface carries.
 */
export function pieceMessage(
  texts: RefusalTexts | null,
  panel: string,
  say: (key: string) => string,
): string {
  return texts?.pieces[coreReason(panel)] ?? say(`bo.req.refuse.message.${panel}`)
}

// ---------- Reading what `core` holds ----------

/** A text a client reads, as `core` checks it: not blank, at most `max`, as typed. */
const fits = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max && v === v.trim()
const both = (v: unknown): v is Texts => {
  const o = v as Record<string, unknown> | null
  return typeof o === 'object' && o !== null && fits(o.fr, TEXT_MAX) && fits(o.en, TEXT_MAX)
}

export function textsOf(value: unknown): Record<Texted, Texts> | null {
  const o = value as Record<string, unknown> | null
  return typeof o === 'object' && o !== null && TEXTED.every((r) => both(o[r]))
    ? (o as Record<Texted, Texts>)
    : null
}

export type Shareable = { label: string } & Texts

export function shareableOf(value: unknown): Shareable[] | null {
  return Array.isArray(value) &&
    value.every((r) => both(r) && fits((r as Shareable).label, LABEL_MAX))
    ? (value as Shareable[])
    : null
}

/** The rows of « Validité des pièces », in the canvas's order; the bank details last, fixed. */
export const VALIDITY_ROWS = [
  'bills',
  'home_insurance',
  'tax_notice',
  'identity',
  'company_register_extract',
] as const
export type ValidityRow = (typeof VALIDITY_ROWS)[number]
export const isValidityRow = (v: unknown): v is ValidityRow =>
  (VALIDITY_ROWS as readonly unknown[]).includes(v)
/** A row whose rule is a number of months after the document's date; the others have their own. */
export const DATED = ['bills', 'home_insurance', 'company_register_extract'] as const
export const isDated = (r: ValidityRow) => (DATED as readonly string[]).includes(r)
export const MONTHS_MIN = 1
export const MONTHS_MAX = 24

export type Validity = {
  months: Record<(typeof DATED)[number], number>
  reasons: Record<ValidityRow, Texted>
  idExtension: boolean
}

const months = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= MONTHS_MIN && (v as number) <= MONTHS_MAX

/** The validity as the three values hold it, or null when one is missing or unreadable. */
export function validityOf(proof: unknown, validity: unknown, extension: unknown): Validity | null {
  const v = validity as Record<string, unknown> | null
  const reasons = (v?.reasons ?? null) as Record<string, unknown> | null
  if (
    !months(proof) ||
    typeof v !== 'object' ||
    v === null ||
    !months(v.homeInsuranceMonths) ||
    !months(v.registerExtractMonths) ||
    typeof reasons !== 'object' ||
    reasons === null ||
    !VALIDITY_ROWS.every((r) => isTexted(reasons[r])) ||
    typeof extension !== 'boolean'
  ) {
    return null
  }
  return {
    months: {
      bills: proof,
      home_insurance: v.homeInsuranceMonths as number,
      company_register_extract: v.registerExtractMonths as number,
    },
    reasons: reasons as Record<ValidityRow, Texted>,
    idExtension: extension,
  }
}

/** What the three sections show, each null when `core` holds none it can read. */
export function refusalsHeld(value: (key: string) => unknown) {
  return {
    texts: textsOf(value(REFUSAL_TEXTS)),
    validity: validityOf(value(PROOF_MONTHS), value(VALIDITY), value(ID_EXTENSION)),
    shareable: shareableOf(value(SHAREABLE)),
  }
}

// ---------- Reading what a panel typed ----------

export type FieldError = { key: string; values?: Record<string, string | number> }

/**
 * A client's text as typed (D3 v190 state 2): required, at most 300 characters, the count said
 * once it is over. `missing` names the error of an empty field, which differs by panel.
 */
export function readText(
  typed: string,
  missing: string,
  max = TEXT_MAX,
): { value: string } | { error: FieldError } {
  const value = typed.trim()
  if (!value) return { error: { key: missing } }
  if (value.length > max)
    return { error: { key: 'bo.params.re.error.long', values: { max, n: value.length } } }
  return { value }
}

/** A label as compliance compares them, as `core` does: case, accents and spaces aside. */
export const labelKey = (label: string) =>
  label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

type Read<T, F extends string> = { value: T } | { errors: Partial<Record<F, FieldError>> }

/** « Modifier un motif de refus » (D3 v189 `BO-94-motif`): both texts, each required. */
export function readReasonTexts(field: (name: 'fr' | 'en') => string): Read<Texts, 'fr' | 'en'> {
  const fr = readText(field('fr'), 'bo.params.re.error.reason.fr')
  const en = readText(field('en'), 'bo.params.re.error.reason.en')
  const errors = {
    ...('error' in fr ? { fr: fr.error } : {}),
    ...('error' in en ? { en: en.error } : {}),
  }
  return 'value' in fr && 'value' in en ? { value: { fr: fr.value, en: en.value } } : { errors }
}

/**
 * « Ajouter un motif partageable » (D3 v189 `BO-94-partageable`, v190 state 4): a label taken by
 * no other reason of the list (`others`, the one being changed left out) and both texts.
 */
export function readShareable(
  field: (name: 'label' | 'fr' | 'en') => string,
  others: readonly string[],
): Read<Shareable, 'label' | 'fr' | 'en'> {
  const label = readText(field('label'), 'bo.params.re.error.label', LABEL_MAX)
  const fr = readText(field('fr'), 'bo.params.re.error.shared.fr')
  const en = readText(field('en'), 'bo.params.re.error.shared.en')
  const taken =
    'value' in label && others.some((o) => labelKey(o) === labelKey(label.value))
      ? { key: 'bo.params.re.error.taken' }
      : null
  const errors = {
    ...('error' in label ? { label: label.error } : taken ? { label: taken } : {}),
    ...('error' in fr ? { fr: fr.error } : {}),
    ...('error' in en ? { en: en.error } : {}),
  }
  return 'value' in label && !taken && 'value' in fr && 'value' in en
    ? { value: { label: label.value, fr: fr.value, en: en.value } }
    : { errors }
}

/** « Valable … mois » (D3 v190 state 3): a whole number from 1 to 24. */
export function readMonths(typed: string): { value: number } | { error: FieldError } {
  const t = typed.trim()
  const n = /^\d+$/.test(t) ? Number(t) : Number.NaN
  return months(n) ? { value: n } : { error: { key: 'bo.params.re.error.months' } }
}

// ---------- The edits, over what `core` holds now ----------

/**
 * The list as a panel leaves it, over what `core` holds now: a reason changed or removed is found
 * by the label the panel showed (`was`); a colleague's change saved since stays. A reason added
 * comes last. Null when the reason the panel changed is no longer there, or the label it takes is
 * now another's.
 */
export function shareableEdit(
  now: readonly Shareable[],
  edit: { was: string | null; next: Shareable | null },
): Shareable[] | null {
  const at =
    edit.was === null
      ? -1
      : now.findIndex((r) => labelKey(r.label) === labelKey(edit.was as string))
  if (edit.was !== null && at < 0) return null
  if (!edit.next) return now.filter((_, i) => i !== at)
  const next = edit.next
  if (now.some((r, i) => i !== at && labelKey(r.label) === labelKey(next.label))) return null
  return at < 0 ? [...now, next] : now.map((r, i) => (i === at ? next : r))
}

/**
 * The latest change of one entry of a value (D3 v190 state 1, « Modifié le … par … Était … »):
 * `pick` takes the entry out of a value; null when the history holds none, or when the entry did
 * not exist before it (an addition says nothing of a value before).
 */
export function entryChange<T>(
  history: readonly HistoryLine[],
  pick: (v: unknown) => T | undefined,
) {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const lines = history.filter((h) => {
    const after = pick(h.after)
    return after !== undefined && !same(after, pick(h.before))
  })
  const last = [...lines].sort((a, b) => b.at.localeCompare(a.at))[0]
  if (!last) return null
  const was = pick(last.before)
  return was === undefined ? null : { at: last.at, by: last.by, was }
}

/**
 * The page's message when a panel's value was not read (its own checks were passed by): a label
 * another reason took (the same as `core`'s refusal, `labels_once`), months out of bounds, or a
 * text missing or too long.
 */
export const TAKEN = 'invalid.value.labels_once'
export const MONTHS_ERROR = 'invalid.months'
export const READ_ERROR = 'invalid.texts'
export const readError = (errors: Partial<Record<string, FieldError>>) =>
  errors.label?.key === 'bo.params.re.error.taken' ? TAKEN : READ_ERROR

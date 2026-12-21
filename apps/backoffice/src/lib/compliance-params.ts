import { EU_HIGH_RISK } from '@1vest/places'
import type { HistoryLine } from './delays'

/**
 * BO-94 « Paramètres », family « Conformité » (D3 v172 `BO-94-parametres`, v189 its edits, #574):
 * the rows of the risk grid in the canvas's order, the durations of review and of screening, the
 * lists of countries and sectors at risk, as `core` holds them (`compliance.risk_grid`,
 * `compliance.review_period_years`, `compliance.rescreen_days`, `compliance.countries_at_risk`,
 * `compliance.sectors`). Pure, so the page, its panels and the tests share it.
 */
export const RISK_GRID = 'compliance.risk_grid'
export const REVIEW_YEARS = 'compliance.review_period_years'
export const RESCREEN_DAYS = 'compliance.rescreen_days'
export const COUNTRIES = 'compliance.countries_at_risk'
export const SECTORS = 'compliance.sectors'

/** The person's five factors (BO-41), then the entity's two (BO-42), as the canvas lists them. */
export const GRID_FACTORS = [
  'pep',
  'screening',
  'country',
  'sector',
  'payer_amount',
  'entity_chain',
  'regulated',
] as const
export type GridFactor = (typeof GRID_FACTORS)[number]
const ENTITY = new Set<string>(['entity_chain', 'regulated'])

/** The effects a factor may have, in the panel's order (D3 v189 `BO-94-facteur`). */
export const EFFECTS = ['enhanced', 'enhanced_escalation', 'one_up', 'simplified'] as const
export type Effect = (typeof EFFECTS)[number]
export const isEffect = (v: unknown): v is Effect => (EFFECTS as readonly unknown[]).includes(v)
export const isFactor = (v: unknown): v is GridFactor =>
  (GRID_FACTORS as readonly unknown[]).includes(v)

export const factorKey = (code: string) =>
  ENTITY.has(code) ? `bo.params.co.factor.${code}` : `bo.grid.factor.${code}`
/** « Simplifiée, quand la loi le permet »: the canvas says when it applies. */
export const effectKey = (effect: string) =>
  effect === 'simplified' ? 'bo.params.co.effect.simplified' : `bo.grid.effect.${effect}`

/** A factor's row: its code and its effect, or none when `core` holds no effect for it. */
export function gridRows(value: unknown) {
  const held = (value ?? {}) as Record<string, unknown>
  return GRID_FACTORS.map((code) => ({
    code,
    effect: isEffect(held[code]) ? (held[code] as Effect) : null,
  }))
}

/**
 * The latest change of one factor's effect in the grid's history (D3 v189 state 1: « Modifié le …
 * par … Était … »), or null when the history holds none.
 */
export function factorChange(history: readonly HistoryLine[], code: string) {
  const effect = (v: unknown) => (v as Record<string, unknown> | null)?.[code]
  const lines = history.filter(
    (h) => effect(h.after) !== undefined && effect(h.after) !== effect(h.before),
  )
  const last = lines.sort((a, b) => b.at.localeCompare(a.at))[0]
  if (!last) return null
  const was = effect(last.before)
  return { at: last.at, by: last.by, was: isEffect(was) ? was : null }
}

/**
 * The latest change of a list (« Même retour pour… une liste », D3 v189 state 1): when, by whom,
 * and the value before it; null when its history holds none.
 */
export function listChange(history: readonly HistoryLine[]) {
  const lines = history.filter((h) => JSON.stringify(h.after) !== JSON.stringify(h.before))
  const last = [...lines].sort((a, b) => b.at.localeCompare(a.at))[0]
  return last ? { at: last.at, by: last.by, was: last.before } : null
}

export const LEVELS = ['enhanced', 'standard', 'simplified'] as const
/**
 * The longest review period of each level, in years: the EU AML Regulation's longest gaps between
 * two updates (Regulation (EU) 2024/1624, art. 26(2): one year for a higher-risk client, five for
 * the others; foundations 8.4). `core` checks the same (`tests/structure/review-years.test.ts`).
 */
export const REVIEW_YEARS_MAX = { enhanced: 1, standard: 5, simplified: 5 } as const
export type Level = (typeof LEVELS)[number]
export type Durations = { years: Record<Level, number>; rescreen: number }
export const DURATION_FIELDS = [...LEVELS, 'rescreen'] as const
export type DurationField = (typeof DURATION_FIELDS)[number]

/** The durations held, or null when one of them is not a whole number above zero. */
export function durationsOf(years: unknown, rescreen: unknown): Durations | null {
  const y = (years ?? {}) as Record<string, unknown>
  const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1
  if (!LEVELS.every((l) => ok(y[l])) || !ok(rescreen)) return null
  return {
    years: {
      enhanced: y.enhanced as number,
      standard: y.standard as number,
      simplified: y.simplified as number,
    },
    rescreen,
  }
}

/** What `saveDurations` answers when the values sent are not durations (the page checks first). */
export const READ_ERROR = 'invalid.durations'

/** An error under a field: its key and what it names. */
export type FieldError = { key: string; values?: Record<string, string | number> }

/**
 * What the form typed (D3 v189 state 6), each field's own error: empty or out of bounds (the
 * longest periods above, 1 to 365 days), not a whole number, or a closer review after a wider one (renforcée ≤
 * standard ≤ simplifiée), said under the closer one. `core` checks the same.
 */
export function readDurations(
  field: (name: DurationField) => string,
): { value: Durations } | { errors: Partial<Record<DurationField, FieldError>> } {
  const errors: Partial<Record<DurationField, FieldError>> = {}
  const read = (name: DurationField, max: number, unit: 'years' | 'days') => {
    const text = field(name).trim()
    if (/^\d+[.,]\d*$/.test(text)) {
      errors[name] = { key: `bo.params.co.error.${unit}.whole` }
      return Number.NaN
    }
    const n = /^\d{1,4}$/.test(text) ? Number(text) : Number.NaN
    if (!(n >= 1 && n <= max))
      errors[name] = { key: `bo.params.co.error.${unit}.${max === 1 ? 'one' : 'range'}` }
    return n
  }
  const years = {
    enhanced: read('enhanced', REVIEW_YEARS_MAX.enhanced, 'years'),
    standard: read('standard', REVIEW_YEARS_MAX.standard, 'years'),
    simplified: read('simplified', REVIEW_YEARS_MAX.simplified, 'years'),
  }
  const rescreen = read('rescreen', 365, 'days')
  const order: [Level, Level][] = [
    ['enhanced', 'standard'],
    ['standard', 'simplified'],
  ]
  for (const [closer, wider] of order) {
    if (errors[closer] || errors[wider] || years[closer] <= years[wider]) continue
    errors[closer] = { key: `bo.params.co.error.after.${closer}`, values: { n: years[wider] } }
  }
  if (Object.keys(errors).length > 0) return { errors }
  return { value: { years, rescreen } }
}

/**
 * What « Enregistrer » sends: a field typed otherwise than the page showed takes the value typed,
 * every other one keeps what `core` holds now, so a save never undoes a colleague's change to a
 * field this page did not touch.
 */
export function durationEdits(shown: Durations, typed: Durations, now: Durations): Durations {
  const pick = (field: DurationField) => {
    const get = (d: Durations) => (field === 'rescreen' ? d.rescreen : d.years[field])
    return get(typed) !== get(shown) ? get(typed) : get(now)
  }
  return {
    years: {
      enhanced: pick('enhanced'),
      standard: pick('standard'),
      simplified: pick('simplified'),
    },
    rescreen: pick('rescreen'),
  }
}

/** How many of the four fields differ from what `core` holds (« 2 changements à enregistrer »). */
export function durationChanges(held: Durations, field: (name: DurationField) => string) {
  const value = (name: DurationField) => (name === 'rescreen' ? held.rescreen : held.years[name])
  return DURATION_FIELDS.filter((name) => field(name).trim() !== String(value(name))).length
}

/** The EU's list, in the annex's order, each with its section (D3 v189 `BO-94-pays`). */
export const EU_COUNTRIES = EU_HIGH_RISK
const sectionOf = new Map(EU_HIGH_RISK.map((c) => [c.iso2, c.section]))
export const euSection = (iso2: string) => sectionOf.get(iso2) ?? null

/** True when the list held is the EU's, whatever its order. */
export function isEuList(codes: readonly string[]) {
  return codes.length === EU_HIGH_RISK.length && EU_HIGH_RISK.every((c) => codes.includes(c.iso2))
}

/**
 * « Ajouter un pays » (D3 v189 state 5): one country at a time, after the others; a country
 * already listed is said, and the list stays as it is.
 */
export function addCountry(
  list: readonly string[],
  code: string,
): { added: false } | { added: true; list: string[] } {
  return list.includes(code) ? { added: false } : { added: true, list: [...list, code] }
}

/**
 * What « Conformité » shows, each value as `core` holds it and its check reads it, or null when
 * one is missing or unreadable: the family is then not offered (no tab, no section leads to it).
 */
export function complianceHeld(value: (key: string) => unknown) {
  const grid = value(RISK_GRID)
  const durations = durationsOf(value(REVIEW_YEARS), value(RESCREEN_DAYS))
  const countries = countriesOf(value(COUNTRIES))
  const sectors = sectorsOf(value(SECTORS))
  return grid && typeof grid === 'object' && durations && countries && sectors
    ? { grid: grid as Record<string, unknown>, durations, countries, sectors }
    : null
}

/**
 * A list as the panel leaves it, applied over what `core` holds now: the codes the panel removed
 * from what it showed leave, those it added come after the others. A colleague's change saved
 * since the panel opened stays (as `durationEdits` does for the durations).
 */
export function listEdits(
  shown: readonly string[],
  typed: readonly string[],
  now: readonly string[],
): string[] {
  const removed = new Set(shown.filter((c) => !typed.includes(c)))
  const kept = now.filter((c) => !removed.has(c))
  return [...kept, ...typed.filter((c) => !shown.includes(c) && !kept.includes(c))]
}

/** Two lists the same, in the same order: nothing to send, nothing to log. */
export const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((c, i) => c === b[i])

/** The countries held, or null when the value is not a list of two-letter codes, each once. */
export function countriesOf(value: unknown): string[] | null {
  return Array.isArray(value) &&
    value.every((c) => typeof c === 'string' && /^[A-Z]{2}$/.test(c)) &&
    new Set(value).size === value.length
    ? (value as string[])
    : null
}

/** The sectors held: every code the file offers and those at risk, or null. */
export function sectorsOf(value: unknown): { codes: string[]; atRisk: string[] } | null {
  const o = value as Record<string, unknown> | null
  const list = (v: unknown) => Array.isArray(v) && v.every((c) => typeof c === 'string')
  if (!o || !list(o.codes) || !list(o.atRisk)) return null
  return { codes: o.codes as string[], atRisk: o.atRisk as string[] }
}

/**
 * The panel's two groups (D3 v189 `BO-94-secteurs`): « Secteurs à part » (every code not a NAF
 * section), then « Sections de la NAF », each in the order `core` holds them.
 */
export function sectorGroups(codes: readonly string[]) {
  const naf = codes.filter((c) => c.startsWith('naf_'))
  return { apart: codes.filter((c) => !c.startsWith('naf_')), naf }
}

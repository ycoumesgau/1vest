import type { HistoryLine } from './delays'

/**
 * BO-94 « Rémunération », form « Contrôle par sondage de l'attestation annuelle » (D3 v202
 * `BO-94-remuneration`): the households drawn, the answer date proposed and the latest one, held
 * by `core` as one value `remuneration.spot_check`. The page repeats `core`'s check to answer
 * before sending; `tests/structure/spot-check-settings.test.ts` holds the bounds equal.
 */
export const SPOT_SETTINGS = 'remuneration.spot_check'
export const SPOT_BOUNDS = { draw: 50, days: 365 } as const

export type SpotSettings = { draw: number; defaultDays: number; horizonDays: number }
export type SpotField = keyof SpotSettings
export const SPOT_FIELDS: readonly SpotField[] = ['draw', 'defaultDays', 'horizonDays']
/** An error's code, as `core` names it: `whole_1_to_50`, `whole_1_to_365`, `at_least_default`. */
export type SpotErrors = Partial<Record<SpotField, string>>

const whole = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max

/** The value `core` holds, or null when it holds none the page can show. */
export function spotSettingsOf(value: unknown): SpotSettings | null {
  const v = (value ?? {}) as Partial<Record<SpotField, unknown>>
  if (!whole(v.draw, SPOT_BOUNDS.draw)) return null
  if (!whole(v.defaultDays, SPOT_BOUNDS.days) || !whole(v.horizonDays, SPOT_BOUNDS.days))
    return null
  return {
    draw: v.draw as number,
    defaultDays: v.defaultDays as number,
    horizonDays: v.horizonDays as number,
  }
}

/** The three fields as typed: each its bounds, then « Au moins la date proposée ». */
export function readSpotSettings(
  field: (name: SpotField) => string,
): { value: SpotSettings } | { errors: SpotErrors } {
  const errors: SpotErrors = {}
  const read = (name: SpotField, max: number) => {
    const text = field(name).trim()
    const n = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN
    if (!whole(n, max)) errors[name] = `whole_1_to_${max}`
    return n
  }
  const value = {
    draw: read('draw', SPOT_BOUNDS.draw),
    defaultDays: read('defaultDays', SPOT_BOUNDS.days),
    horizonDays: read('horizonDays', SPOT_BOUNDS.days),
  }
  if (!errors.defaultDays && !errors.horizonDays && value.horizonDays < value.defaultDays)
    errors.horizonDays = 'at_least_default'
  return Object.keys(errors).length > 0 ? { errors } : { value }
}

/** How many fields differ from what `core` holds, for the form's foot. */
export const spotChanges = (held: SpotSettings, field: (name: SpotField) => string) =>
  SPOT_FIELDS.filter((f) => field(f).trim() !== String(held[f])).length

/** « Derniers changements »: the latest value set, by whom and when, or the house's own. */
export function spotChange(history: readonly HistoryLine[]) {
  const [last] = [...history].sort((a, b) => b.at.localeCompare(a.at))
  const after = last ? spotSettingsOf(last.after) : null
  return last && after ? { value: after, at: last.at, by: last.by } : null
}

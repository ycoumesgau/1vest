import { type Locale, t } from '@1vest/i18n'

/**
 * What a refusal of `core` says after the click (#897 lot E): a 403, a 409, a 404 or a 429 is not
 * a fault to try again, so its class picks a text of its own; the rest keeps the screen's « try
 * again » text. A screen that holds a text for the exact code says that one first.
 */
export type Refusal = 'forbidden' | 'changed' | 'gone' | 'limit'

export function refusalOf(status: number | undefined): Refusal | null {
  if (status === 403) return 'forbidden'
  if (status === 409) return 'changed'
  if (status === 404) return 'gone'
  if (status === 429) return 'limit'
  return null
}

/** The key of a refusal's text, or null when the screen's own « try again » text stands. */
export const refusalKey = (status: number | undefined) => {
  const refusal = refusalOf(status)
  return refusal ? (`ui.refusal.${refusal}` as const) : null
}

/** The text a refused write shows: its refusal's, else the screen's own `fallback`. */
export function failedText(status: number | undefined, fallback: string, locale: Locale): string {
  const key = refusalKey(status)
  return key ? t(key, locale) : fallback
}

/** A form's error after a refused write: the refusal's class, else `failed` (the screen's text). */
export const refusedAs = (status: number): Refusal | 'failed' => refusalOf(status) ?? 'failed'

const REFUSALS: readonly string[] = ['forbidden', 'changed', 'gone', 'limit']

/** Whether a form's error is a refusal's class, which says its own text. */
export const isRefusal = (error: string | undefined): error is Refusal =>
  error !== undefined && REFUSALS.includes(error)

/** The text of a form's error: a refusal's class says its own, anything else the screen's. */
export function saidFor(error: string | undefined, fallback: string, locale: Locale): string {
  return isRefusal(error) ? t(`ui.refusal.${error}`, locale) : fallback
}

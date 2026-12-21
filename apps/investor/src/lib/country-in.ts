// « en France », « au Portugal » (D1 INV-44) moved to `@1vest/i18n`, now that the back
// office words countries too.
export { inCountry, theCountry } from '@1vest/i18n'

/** « 01/09/2021 » as `core` keeps a day, « 2021-09-01 »; null for what is not a day. */
export function dayOf(text: string): string | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/.exec(text)
  if (!m) return null
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const at = new Date(Date.UTC(y, mo - 1, d))
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d) return null
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** « 2021-09-01 » written « 01/09/2021 », as the person types it. */
export const textOfDay = (day: unknown) =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? day.split('-').reverse().join('/')
    : ''

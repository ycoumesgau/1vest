import type { Locale } from '@1vest/i18n'
import { amountOf } from '@1vest/portal/redemptions/figures'
import { day, money } from './format'

/**
 * The words of PAR-21 « Préparer un rachat » and of the request on the « Synthèse » (D2 v153
 * `PAR-21-rachat`, `PAR-21-rachat-etats`): units keep their fraction and drop trailing zeros
 * (foundations 6.6), days carry their weekday.
 */

const tag = (locale: Locale) => (locale === 'en' ? 'en-GB' : 'fr-FR')

/** « 50,47 », « 331 »: a redemption's units, with the fraction the class allows. */
export const unitsText = (scaled: number, decimals: number, locale: Locale) =>
  (scaled / 10 ** decimals).toLocaleString(tag(locale), { maximumFractionDigits: decimals })

/** A NAV given as its decimal text, in euros to the cent: « 158,51 € » (as INV-26 shows it). */
export const navText = (value: string, locale: Locale) => money(amountOf(1, 0, value), locale)

/** « Jeudi 31/12/2026 », or « jeudi 31/12/2026 » inside a sentence. */
export function longDay(at: string, locale: Locale, start = true) {
  const weekday = new Intl.DateTimeFormat(tag(locale), {
    weekday: 'long',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))
  const first = start || locale === 'en' ? weekday.charAt(0).toUpperCase() : weekday.charAt(0)
  return `${first}${weekday.slice(1)} ${day(at, locale)}`
}

/** « 31/12 »: the day and month of a centralisation, in a line that already names the year. */
export const dayMonth = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(tag(locale), {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))

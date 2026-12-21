import type { Locale } from '@1vest/i18n'
import { clock, day, say } from './format'

const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris' }).format(at)

/** A client's message's time (D2 v214): « aujourd'hui à 16:05 », « le 02/12/2026 à 11:20 ». */
export function messageAt(iso: string, locale: Locale, now = new Date()) {
  const time = clock(iso, locale)
  return parisDay(new Date(iso)) === parisDay(now)
    ? say('partner.msg.today', locale, { time })
    : say('partner.msg.day', locale, { date: day(iso, locale), time })
}

/** « Aujourd'hui à 16:05 » at the head of a line. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

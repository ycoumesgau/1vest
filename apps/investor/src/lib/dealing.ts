import type { Subscription } from './core'
import type { Texts } from './text'

type Dealing = NonNullable<Subscription['dealing']>

const tag = (x: Texts) => (x.l === 'en' ? 'en-GB' : 'fr-FR')

/**
 * « Mercredi 02/12/2026 » at the start of a value, « mercredi 02/12/2026 » inside a sentence:
 * the weekday spelled, then the day as everywhere else.
 */
export function longDay(at: string, x: Texts, start = true) {
  const weekday = new Intl.DateTimeFormat(tag(x), {
    weekday: 'long',
    timeZone: 'Europe/Paris',
  }).format(new Date(at))
  const first = start ? weekday.charAt(0).toUpperCase() : weekday.charAt(0)
  return `${first}${weekday.slice(1)} ${x.day(at)}`
}

/** « 12 h », « 12 h 30 » in French; « 12:00 » in English. */
export function clockOf(time: string, x: Texts) {
  const [h = '0', m = '00'] = time.split(':')
  if (x.l === 'en') return `${h.padStart(2, '0')}:${m}`
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`
}

/** The weekday of an ISO weekday number (1 Monday … 7 Sunday), lower case as in a sentence. */
export function weekdayOf(n: number, x: Texts) {
  // 2024-01-01 is a Monday.
  const day = new Date(Date.UTC(2024, 0, n))
  return new Intl.DateTimeFormat(tag(x), { weekday: 'long', timeZone: 'UTC' }).format(day)
}

const paris = (d: Dealing) => d.rule?.timeZone === 'Europe/Paris'

/** « Ordres pris en compte chaque jeudi à 12 h, heure de Paris » (D1 `Suivi`). */
export function ruleOf(dealing: Subscription['dealing'], x: Texts) {
  if (!dealing?.rule) return undefined
  const values = {
    weekday: weekdayOf(dealing.rule.weekday, x),
    time: clockOf(dealing.rule.time, x),
  }
  return x.say(paris(dealing) ? 'inv.dealing.rule.paris' : 'inv.dealing.rule', values)
}

/** « Jeudi 03/12/2026, à 12 h, heure de Paris » (D1 `SuiviReglement`). */
export function nextDealingOf(dealing: Subscription['dealing'], x: Texts) {
  if (!dealing) return undefined
  const date = longDay(dealing.dealingDate, x)
  if (!dealing.rule) return date
  const values = { date, time: clockOf(dealing.rule.time, x) }
  return x.say(paris(dealing) ? 'inv.dealing.next.paris' : 'inv.dealing.next', values)
}

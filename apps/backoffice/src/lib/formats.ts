import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { Me } from '@1vest/portal/server'
import { fill, formatAmount, formatDate } from '@1vest/ui'

/**
 * The words and formats of a back-office page (issue #138): every text is a key of
 * `packages/i18n` (rule 1), filled with its values; amounts, dates and times by `Intl`, in Paris.
 */
export type Say = (key: string, values?: Record<string, string | number>) => string

export function sayer(locale: Locale): Say {
  return (key, values) => {
    const text = t(key as MessageKey, locale)
    if (text === undefined) return ''
    return values ? fill(text, values) : text
  }
}

export type Words = {
  locale: Locale
  say: Say
  me: Me | null
  /** An amount of `core`, in minor units. */
  money: (minor: number | null | undefined, currency?: string, decimals?: number) => string
  date: (at: string | null | undefined) => string
  time: (at: string | null | undefined) => string
  /** « Jeudi 12/11/2026 ». */
  day: (at: string) => string
  /** « 10/11/2026 à 16:02 ». */
  dateTime: (at: string | null | undefined) => string
}

const clock = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))

/**
 * The words and formats of a language, with no session: amounts, dates and times by `Intl`, in
 * Paris. A page adds its caller (`words`); a test reads them as the page writes them.
 */
export function formatsOf(locale: Locale): Omit<Words, 'me'> {
  const say = sayer(locale)
  return {
    locale,
    say,
    money: (minor, currency = 'EUR', decimals = 2) =>
      minor === null || minor === undefined
        ? ''
        : formatAmount(minor / 100, { locale, currency, decimals }),
    date: (at) => (at ? formatDate(at, locale) : ''),
    time: (at) => (at ? clock(at, locale) : ''),
    day: (at) => {
      const weekday = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
        timeZone: 'Europe/Paris',
        weekday: 'long',
      }).format(new Date(at))
      return `${weekday[0]?.toUpperCase()}${weekday.slice(1)} ${formatDate(at, locale)}`
    },
    dateTime: (at) =>
      at ? say('bo.at', { date: formatDate(at, locale), time: clock(at, locale) }) : '',
  }
}

/** « Sarah B. »: the first name and the initial, as the canvas names a colleague. */
export function short(name: string | null | undefined): string {
  if (!name) return ''
  const [first, ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1)
  return last ? `${first} ${last[0]}.` : (first ?? '')
}

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { locale } from '@1vest/portal/server'
import { fill, formatAmount, formatDate, formatPercent } from '@1vest/ui'

/** The session's language (the visitor's choice, else the account's, else French). */
export const lang = () => locale('investor')

/**
 * The texts of one request in one language: `say(key, values)` fills `{{name}}`, money is in
 * cents as `core` keeps it, dates in Paris time.
 */
export function texts(l: Locale) {
  const say = (key: MessageKey, values?: Record<string, string | number>) =>
    values ? fill(t(key, l), values) : t(key, l)
  const money = (cents: number, currency = 'EUR') =>
    formatAmount(cents / 100, { locale: l, currency })
  /** « 52 467 € »: an amount rounded to the euro, where the frame drops the cents (a chart). */
  const euros = (cents: number, currency = 'EUR') =>
    formatAmount(Math.round(cents / 100), { locale: l, currency, decimals: 0 })
  const day = (at: string | Date) => formatDate(at, l)
  const hour = (at: string | Date) =>
    new Intl.DateTimeFormat(l === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(typeof at === 'string' ? new Date(at) : at)
  /** A rate in basis points: 200 is « 2 % ». */
  const rate = (bp: number, decimals = bp % 100 === 0 ? 0 : 1) =>
    formatPercent(bp / 100, { locale: l, decimals })
  return { l, say, money, euros, day, hour, rate }
}

export type Texts = ReturnType<typeof texts>

export async function sayer() {
  return texts(await lang())
}

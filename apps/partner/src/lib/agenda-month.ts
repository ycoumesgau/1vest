import type { Locale, MessageKey } from '@1vest/i18n'
import { type AgendaItem, hrefOf, kindOf, type Period, rangeOf, rowOf, toConfirm } from './agenda'
import { counted, money, say } from './format'

/**
 * PAR-27 « Mois » (D2 v153 `PAR-27-mois`, v157 `PAR-27-etats` 11, D0 v107 MonthCalendar on the
 * adviser's side): the month shown, its days, the grid's entries (one per day, kind and fund, the
 * clients counted), the line under its head and the text that ends it.
 */

/**
 * The view of PAR-27 kept for the browser's session (D2 v157 `PAR-27-etats` 11). Here, not in the
 * action's file: a « use server » file exports async functions only.
 */
export const AGENDA_VIEW_COOKIE = 'par_agenda_view'

/** `YYYY-MM`, or the current month when the address says nothing readable or too far. */
export function monthOf(word: string | undefined, today: string) {
  if (!word || !/^\d{4}-(0[1-9]|1[0-2])$/.test(word)) return today.slice(0, 7)
  // Ten years either way, counted in months: past that, an address is not a month to read.
  const index = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7))
  return Math.abs(index(word) - index(today)) <= 120 ? word : today.slice(0, 7)
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** The first and last day of a month, `YYYY-MM-DD`. */
export function daysOf(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return { from: `${month}-01`, to: ymd(new Date(Date.UTC(y, m, 0))) }
}

/** The last day of the third month after `day`'s month. */
const threeMonthsAfter = (day: string) => {
  const d = utc(day)
  return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 4, 0)))
}

/**
 * How far the end text looks after the month: the end of the list's period (D2: « d'ici au
 * 28/02/2027 » under December, on 27/11 with « 3 prochains mois »), or, when the month shown
 * reaches it or the period is the past, three months after the month.
 */
export function horizonOf(month: string, period: Period, today: string) {
  const last = daysOf(month).to
  const end = period === 'passees' ? null : rangeOf(period, today).to
  return end && end > last ? end : threeMonthsAfter(last)
}

/** « décembre 2026 », « December 2026 ». */
export function monthName(month: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utc(`${month}-01`))
}

/** « 12,5 parts »: a redemption's units, as the rows say them. */
const unitsOfRow = (i: AgendaItem, locale: Locale) => rowOf(i, false, locale, false).amount

/**
 * The grid's entries: one per day, kind and fund (a file update, per its reason), whatever the
 * number of clients. The amount is their sum, « À confirmer » as soon as one is not fixed; a
 * cancelled date stays an entry of its own. Read with the clients, each with an amount when it
 * is fixed (D0 v107: « 2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 € », and
 * « 1 client : Hugo Castagné 1 550,00 € »). One client leads to her portfolio, as her row does;
 * several, to their rows under the grid.
 */
export function monthEntries(items: AgendaItem[], locale: Locale) {
  const groups = new Map<string, AgendaItem[]>()
  for (const i of items) {
    const key = [
      i.date,
      kindOf(i, locale),
      // A day's debits are one entry, whatever their funds (D2 v207 `PAR-27-prelevement`).
      i.kind === 'debit' ? '' : (i.fund?.id ?? i.reason ?? ''),
      i.status === 'cancelled' ? 'cancelled' : '',
    ].join('|')
    groups.set(key, [...(groups.get(key) ?? []), i])
  }
  return [...groups.entries()].map(([key, list]) => {
    const first = list[0] as AgendaItem
    const row = rowOf(first, false, locale, false)
    const tbc = list.some(toConfirm)
    const fixed = (i: AgendaItem) => i.amount !== null && i.status !== 'cancelled'
    // Units of different classes do not add up: several clients' redemption says no sum.
    const summed = first.kind !== 'redemption' && list.every(fixed)
    const amount =
      list.length === 1
        ? row.amount
        : summed
          ? money(
              list.reduce((sum, i) => sum + (i.amount ?? 0), 0),
              locale,
            )
          : undefined
    if (first.kind === 'debit') return debitEntry(key, list, locale)
    const holders = new Map<string, AgendaItem[]>()
    for (const i of list) holders.set(i.holder.id, [...(holders.get(i.holder.id) ?? []), i])
    const names = [...holders.values()].map((own) => {
      const named = own[0] as AgendaItem
      const shown =
        named.kind === 'redemption'
          ? unitsOfRow(named, locale)
          : own.every(fixed)
            ? money(
                own.reduce((sum, i) => sum + (i.amount ?? 0), 0),
                locale,
              )
            : undefined
      return shown ? `${named.holder.name} ${shown}` : named.holder.name
    })
    return {
      id: key,
      date: first.date,
      kind: row.kind,
      // One or two words in the cell, the whole nature read (D0 v107 README, D2 v153).
      short: say(`partner.agenda.month.short.${first.kind}` as MessageKey, locale),
      subject: row.subject,
      status: row.status,
      amount,
      toConfirm: tbc,
      off: row.off,
      href: holders.size === 1 ? hrefOf(first) : undefined,
      count: holders.size,
      holders: [...holders.keys()],
      clients: counted('partner.agenda.month.clients', holders.size, locale, {
        list: names.join(', '),
      }),
    }
  })
}

/**
 * A day's debits (D2 v207 `PAR-27-prelevement`): one entry « Prélèvement » with the number of
 * clients, its status where an amount would be, « Prévu » as long as one is still planned; it
 * opens the day in the list, never a client.
 */
function debitEntry(key: string, list: AgendaItem[], locale: Locale) {
  const first = list[0] as AgendaItem
  const row = rowOf(first, false, locale, false)
  const planned = list.find((i) => i.status !== 'debit_collected') ?? first
  const status = rowOf(planned, false, locale, false).status
  const holders = new Map<string, string>()
  for (const i of list) holders.set(i.holder.id, i.holder.name)
  return {
    id: key,
    date: first.date,
    kind: row.kind,
    short: say('partner.agenda.month.short.debit', locale),
    subject: '',
    status,
    amount: status.label,
    toConfirm: false,
    off: false,
    href: undefined,
    count: holders.size,
    holders: [...holders.keys()],
    clients: counted('partner.agenda.month.clients', holders.size, locale, {
      list: [...holders.values()].join(', '),
    }),
  }
}

/** « En décembre 2026 : 7 650,00 € à recevoir · 0,00 € à verser · … ». */
export const summaryOf = (month: string, line: string, locale: Locale) =>
  say('partner.agenda.month.summary', locale, { month: monthName(month, locale), line })

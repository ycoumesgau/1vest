import type { Locale, MessageKey } from '@1vest/i18n'
import { callCore, caller } from '@1vest/portal/server'
import { type BadgeTone, formatDate } from '@1vest/ui'
import type { CatalogueFund } from './core'
import { counted, money, parisDay, say, sayMaybe } from './format'
import { firmClasses, subscribable } from './fund'

/**
 * PAR-27 « Agenda », PAR-10 and PAR-25 « Prochaines échéances » (lot 7, #439; D2 v153 `PAR-27`,
 * `PAR-27-etats`, `Main`, `PAR-25`): what `core` dates for the firm's clients (`GET calendar`),
 * how a line reads (foundations 7.5) and the totals of a week or a month. Only what 1vest
 * announced: an amount not fixed is « Montant à confirmer », left out of every total.
 */

export type AgendaKind =
  | 'capital_call'
  | 'distribution'
  | 'assembly'
  | 'redemption'
  | 'file_update'
  | 'debit'
export const KINDS: readonly AgendaKind[] = [
  'capital_call',
  'distribution',
  'assembly',
  'redemption',
  'file_update',
  'debit',
]

/** The kinds PAR-27's « Type d'échéance » offers: every kind, a firm's redemptions included (#439). */
export const FILTER_KINDS: readonly AgendaKind[] = KINDS

export type AgendaItem = {
  key: string
  kind: AgendaKind
  date: string
  status: string
  subjectId: string
  holder: { id: string; name: string; gender: 'female' | 'male' | null }
  fund: { id: string; name: string; shortName: string | null } | null
  /** A debit's subscription: the day it was signed (« souscription du 14/12/2026 »). */
  subscription?: { shareClass: string | null; signedOn: string | null } | null
  amount: number | null
  currency: string
  perUnit: string | null
  units: { scaled: number; decimals: number } | null
  tranche: number | null
  first: boolean
  example: boolean
  reason: string | null
  adviser: { id: string; name: string } | null
  restricted: boolean
}

export type AgendaQuery = {
  holderId?: string
  fundId?: string
  kind?: string
  from?: string | null
  to?: string | null
  scope?: 'mine' | 'all'
  adviserId?: string
}

/** Every line `core` dates for the firm's clients that match, page after page; null on a refusal. */
export async function agendaItems(query: AgendaQuery): Promise<AgendaItem[] | null> {
  const base = Object.fromEntries(
    Object.entries(query).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '',
    ),
  )
  const items: AgendaItem[] = []
  let cursor: string | null = null
  for (let i = 0; i < 20; i++) {
    const params: Record<string, string> = { ...base, limit: '100' }
    if (cursor) params.cursor = cursor
    const response = await callCore('partner/calendar', { ...(await caller()), query: params })
    if (response.status >= 500) throw new Error(`core answered ${response.status}`)
    if (response.status !== 200) return null
    const body = (await response.json()) as { items: AgendaItem[]; next: string | null }
    items.push(...body.items)
    cursor = body.next
    if (!cursor) break
  }
  return items
}

/** Today in Paris, `YYYY-MM-DD`. */
export const todayOf = (now = new Date()) => parisDay(now)

const utc = (date: string) => new Date(`${date}T00:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
export const plusDays = (date: string, days: number) =>
  ymd(new Date(utc(date).getTime() + days * 86_400_000))
/** The last day of the month `months` after the month of `date`. */
const monthEnd = (date: string, months: number) => {
  const d = utc(date)
  return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)))
}

/** « Période » (D2 `PAR-27`): the coming 30 days, 3 months (by default) or 12 months, or the past. */
export const PERIODS = ['30-jours', '3-mois', '12-mois', 'passees'] as const
export type Period = (typeof PERIODS)[number]
export const periodOf = (word: string | undefined): Period =>
  (PERIODS as readonly string[]).includes(word ?? '') ? (word as Period) : '3-mois'

/**
 * The days a period covers, both inclusive: « 3 prochains mois » from today to the end of the
 * third month after this one (D2: « du 27/11/2026 au 28/02/2027 »); the past, up to yesterday.
 */
export function rangeOf(period: Period, today: string): { from: string | null; to: string } {
  if (period === '30-jours') return { from: today, to: plusDays(today, 30) }
  if (period === '12-mois') return { from: today, to: monthEnd(today, 12) }
  if (period === 'passees') return { from: null, to: plusDays(today, -1) }
  return { from: today, to: monthEnd(today, 3) }
}

const RECEIVED: readonly AgendaKind[] = ['distribution', 'redemption']
// A subscription's direct debit is in no total (D2 v207 `PAR-27-prelevement`).
const MONEY: readonly AgendaKind[] = ['capital_call', 'distribution', 'redemption']

/** What brings nothing in or out: a cancelled date, a redemption 1vest did not execute. */
const OFF: readonly string[] = ['cancelled', 'redemption_not_executed']

/** A date whose amount is not fixed yet: out of every total, counted beside them. */
export const toConfirm = (i: AgendaItem) =>
  MONEY.includes(i.kind) && i.amount === null && !OFF.includes(i.status)

export type Totals = { receive: number; pay: number; tbc: number }

/** What the clients receive and pay over some dates, a cancelled date or one to confirm aside. */
export function totalsOf(items: AgendaItem[]): Totals {
  const totals: Totals = { receive: 0, pay: 0, tbc: 0 }
  for (const i of items) {
    if (toConfirm(i)) totals.tbc += 1
    if (i.amount === null || OFF.includes(i.status)) continue
    if (RECEIVED.includes(i.kind)) totals.receive += i.amount
    if (i.kind === 'capital_call') totals.pay += i.amount
  }
  return totals
}

/** The Monday of a date's week (D2: « Semaine du 30 novembre 2026 »). */
export function mondayOf(date: string) {
  const d = utc(date)
  return plusDays(date, -((d.getUTCDay() + 6) % 7))
}

export type Group = { key: string; title: string; items: AgendaItem[]; totals: Totals }

/** The lines by week or by month, in the order given, each with its totals. */
export function groupsOf(items: AgendaItem[], by: 'week' | 'month', locale: Locale): Group[] {
  const groups: Group[] = []
  for (const i of items) {
    const key = by === 'week' ? mondayOf(i.date) : i.date.slice(0, 7)
    let group = groups.at(-1)
    if (group?.key !== key) {
      group = {
        key,
        title:
          by === 'week'
            ? say('partner.agenda.week', locale, { date: formatDate(key, locale, 'long') })
            : monthTitle(key, locale),
        items: [],
        totals: { receive: 0, pay: 0, tbc: 0 },
      }
      groups.push(group)
    }
    group.items.push(i)
  }
  for (const g of groups) g.totals = totalsOf(g.items)
  return groups
}

const monthName = (month: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    month: 'long',
    timeZone: 'UTC',
  }).format(utc(`${month}-01`))
const capital = (s: string) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1)

/** « Décembre 2026 ». */
export const monthTitle = (month: string, locale: Locale) =>
  `${capital(monthName(month, locale))} ${month.slice(0, 4)}`

/**
 * The months of the period after the last line, which nothing falls in (D2: « Janvier et février
 * 2027 », then « Aucune échéance annoncée pour vos clients »): their names, or null. With no line,
 * every month of the period.
 */
export function emptyMonths(
  items: AgendaItem[],
  range: { from: string | null; to: string },
  locale: Locale,
): string | null {
  const nextOf = (m: string) => {
    const d = utc(`${m}-01`)
    return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))).slice(0, 7)
  }
  const last = items.at(-1)?.date.slice(0, 7)
  const start = last ? nextOf(last) : range.from?.slice(0, 7)
  if (!start) return null
  const months: string[] = []
  for (let m = start; m <= range.to.slice(0, 7); m = nextOf(m)) months.push(m)
  if (months.length === 0) return null
  const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const years = new Set(months.map((m) => m.slice(0, 4)))
  if (years.size === 1)
    return `${capital(list.format(months.map((m) => monthName(m, locale))))} ${[...years][0]}`
  return capital(list.format(months.map((m) => `${monthName(m, locale)} ${m.slice(0, 4)}`)))
}

/** The totals of a group, as the kit's EventTotals reads them (D2: « Hors totaux » only with one). */
export function totalItems(totals: Totals, locale: Locale, past = false) {
  const items = [
    {
      label: say(past ? 'partner.agenda.received' : 'partner.agenda.receive', locale),
      value: money(totals.receive, locale),
    },
    {
      label: say(past ? 'partner.agenda.paid' : 'partner.agenda.pay', locale),
      value: money(totals.pay, locale),
    },
  ]
  if (totals.tbc > 0)
    items.push({
      label: say('partner.agenda.out', locale),
      value: counted('partner.agenda.tbc.count', totals.tbc, locale),
    })
  return items
}

/**
 * « 7 650,00 € à recevoir · 0,00 € à verser · 3 montants à confirmer, hors totaux »; over past
 * dates, « reçus » and « versés », as the heading says « ont reçu et versé ».
 */
export function totalsLine(totals: Totals, locale: Locale, past = false) {
  const amount = (cents: number) => ({ amount: money(cents, locale) })
  const parts = [
    say(
      past ? 'partner.agenda.line.received' : 'partner.agenda.line.receive',
      locale,
      amount(totals.receive),
    ),
    say(past ? 'partner.agenda.line.paid' : 'partner.agenda.line.pay', locale, amount(totals.pay)),
  ]
  if (totals.tbc > 0) parts.push(counted('partner.agenda.line.tbc', totals.tbc, locale))
  return parts.join(' · ')
}

const TONES: Record<string, BadgeTone> = {
  announced: 'neutral',
  to_pay: 'warning',
  to_receive: 'info',
  paid: 'success',
  received: 'success',
  held: 'neutral',
  cancelled: 'neutral',
  redemption_requested: 'neutral',
  redemption_centralised: 'info',
  redemption_executed: 'success',
  redemption_partly_executed: 'warning',
  redemption_not_executed: 'error',
  to_do: 'warning',
  debit_planned: 'neutral',
  debit_collected: 'success',
  debit_suspended: 'neutral',
}

/** The nature of a line: « Première distribution », « Appel de fonds, tranche 2 ». */
export function kindOf(i: AgendaItem, locale: Locale) {
  if (i.kind === 'distribution' && i.first)
    return say('partner.agenda.kind.distribution.first', locale)
  if (i.kind === 'capital_call' && i.tranche)
    return say('partner.agenda.kind.capital_call.tranche', locale, { n: i.tranche })
  return say(`partner.agenda.kind.${i.kind}` as MessageKey, locale)
}

/** What a file update is about (« Revue annuelle du dossier »); a fund line's fund. */
function subjectOf(i: AgendaItem, locale: Locale) {
  if (i.kind === 'file_update')
    return (
      sayMaybe(`partner.agenda.file.${i.reason ?? 'other'}`, locale) ??
      say('partner.agenda.file.other', locale)
    )
  return i.fund?.name ?? ''
}

/** « Camille Vasseur », or on the whole firm « Camille Vasseur, suivie par Julien Abadie ». */
export function clientOf(i: AgendaItem, firm: boolean, locale: Locale) {
  if (!firm || !i.adviser) return i.holder.name
  // A company or a client without civility: « suivi par », as French says « ce client ».
  const key =
    i.holder.gender === 'female' ? 'partner.agenda.followed.f' : 'partner.agenda.followed.m'
  return say(key as MessageKey, locale, { client: i.holder.name, adviser: i.adviser.name })
}

/**
 * Where a line leads: the client's portfolio (PAR-25), her file for an update, the subscription's
 * follow-up (PAR-33) for its direct debit.
 */
export const hrefOf = (i: AgendaItem) =>
  i.kind === 'debit'
    ? `/souscriptions/${encodeURIComponent(i.subjectId)}`
    : `/clients/${encodeURIComponent(i.holder.id)}/${i.kind === 'file_update' ? 'dossier' : 'portefeuille'}`

/** « 50 parts », « 12,5 parts »: a whole number without decimals (foundations 6.6). */
function unitsText(units: { scaled: number; decimals: number }, locale: Locale) {
  const value = units.scaled / 10 ** units.decimals
  const text = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: units.decimals,
  }).format(value)
  return counted('partner.agenda.units', value === 1 ? 1 : 2, locale, { units: text })
}

/** A line as the kit's EventRow draws it (D2 `PAR-27`). */
export function rowOf(i: AgendaItem, firm: boolean, locale: Locale, withClient = true) {
  const tbc = toConfirm(i)
  // D2 v207 `PAR-27-prelevement`: a debit shows no amount; its meta says the subscription's day.
  const signedOn = i.kind === 'debit' ? i.subscription?.signedOn : null
  const amount =
    i.kind === 'debit'
      ? undefined
      : i.kind === 'redemption' && i.units
        ? unitsText(i.units, locale)
        : i.amount !== null && i.status !== 'cancelled'
          ? money(i.amount, locale)
          : undefined
  const perUnit =
    i.perUnit && amount !== undefined
      ? say('partner.agenda.per_unit', locale, {
          amount: money(Math.round(Number(i.perUnit) * 100), locale),
        })
      : undefined
  return {
    id: i.key,
    date: i.date,
    kind: kindOf(i, locale),
    subject: subjectOf(i, locale),
    before: withClient ? clientOf(i, firm, locale) : undefined,
    reason: signedOn
      ? say('partner.agenda.debit.signed', locale, { date: formatDate(signedOn, locale) })
      : i.status === 'cancelled' && i.reason
        ? i.reason
        : undefined,
    status: {
      tone: TONES[i.status] ?? 'neutral',
      label: say(`partner.agenda.status.${i.status}` as MessageKey, locale),
    },
    amount,
    detail: perUnit,
    toConfirm: tbc,
    demo: i.example,
    off: i.status === 'cancelled',
    href: hrefOf(i),
  }
}

/**
 * « Prochaines échéances » of PAR-10 and PAR-25 (D2 `Main`, `PAR-25`, `PAR-10-etats` 4): the dates
 * of the next 30 days, cancelled ones left out, three at most; on the dashboard, what today and the
 * 7 days after it bring in and take out (D2 `Main`: on 27/11, « Dans les 7 jours » counts the
 * distribution of 04/12).
 */
export function nextOf(items: AgendaItem[], today: string) {
  const until = plusDays(today, 30)
  const week = plusDays(today, 7)
  const ahead = items
    // D2 draws the debit in PAR-27 only: PAR-10 and PAR-25 keep the fund's dates.
    .filter(
      (i) => i.kind !== 'debit' && i.status !== 'cancelled' && i.date >= today && i.date <= until,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
  return {
    rows: ahead.slice(0, 3),
    week: totalsOf(ahead.filter((i) => i.date <= week)),
    range: { from: today, to: until },
  }
}

/** « Dans les 7 jours, à recevoir 1 550,00 € · à verser 0,00 € » (D2 `Main`). */
export function weekItems(totals: Totals, locale: Locale) {
  return [
    { label: say('partner.agenda.next.week', locale), value: money(totals.receive, locale) },
    { label: say('partner.agenda.next.week.pay', locale), value: money(totals.pay, locale) },
  ]
}

/** The lines a distribution's amount may be put to work on: a confirmed one still to receive. */
export const reinvestable = (i: AgendaItem) =>
  i.kind === 'distribution' && i.status === 'to_receive' && i.amount !== null

/**
 * What a line offers at its end (D2 `PAR-27`, `PAR-27-etats` 5): « Fonds ouverts pour ce montant »
 * on a confirmed distribution still to receive, but the sentence on restricted operations when
 * her file is restricted; nothing on any other line.
 */
export const actionOf = (i: AgendaItem): 'funds' | 'restricted' | null =>
  reinvestable(i) ? (i.restricted ? 'restricted' : 'funds') : null

export type OpenFund = { id: string; name: string; classId: string; line: string }
export type FundsFor = { listed: OpenFund[]; over: string[] }

/**
 * « Fonds ouverts pour ce montant » (D2 `PAR-27-etats` 1 and 3), by rule and without AI: the funds
 * open to the firm's clients (their class under its distribution agreement), whose minimum does
 * not exceed the amount, in the catalogue's order; those left out for their minimum, named.
 */
/** « de 1vest » is « de 1vest » in French; English says the name alone, its sentence says « of ». */
export function ofName(name: string, locale: Locale) {
  const vowel = /^[aeiouyàâäéèêëîïôöûüœæh]/i.test(name)
  return say(vowel ? 'partner.agenda.of.vowel' : 'partner.agenda.of', locale, { name })
}

export function fundsFor(amount: number, catalogue: CatalogueFund[], locale: Locale): FundsFor {
  const listed: OpenFund[] = []
  const over: string[] = []
  for (const fund of catalogue) {
    if (!subscribable(fund)) continue
    const cls = firmClasses(fund)[0]
    if (!cls) continue
    const minimum = cls.minimumAmount ?? 0
    const kind = fund.assetClass
      ? sayMaybe(`partner.agenda.class.${fund.assetClass}`, locale)
      : null
    if (minimum <= amount) {
      listed.push({
        id: fund.id,
        name: fund.name,
        classId: cls.id,
        line: [
          say('partner.agenda.funds.class', locale, { code: cls.code }),
          kind,
          minimum > 0
            ? say('partner.agenda.funds.minimum', locale, { amount: money(minimum, locale, 0) })
            : null,
          say('partner.agenda.funds.open', locale),
        ]
          .filter(Boolean)
          .join(' · '),
      })
    } else {
      over.push(
        say('partner.agenda.funds.over', locale, {
          fund: fund.name,
          code: cls.code,
          amount: money(minimum, locale, 0),
        }),
      )
    }
  }
  return { listed, over }
}

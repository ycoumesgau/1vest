import type { MessageKey } from '@1vest/i18n'
import { callCore, caller } from '@1vest/portal/server'
import { type BadgeTone, parisDay } from '@1vest/ui'
import { cache } from 'react'
import { api, ID } from './core'
import { unitsText } from './positions'
import type { Texts } from './text'

/**
 * INV-27 « Calendrier », INV-25 « Détail d'une échéance » and INV-10 « Prochaines échéances »
 * (lot 7, #439): what `core` dates for her (`GET calendar`, `GET calendar/{id}`), and how a line
 * reads (foundations 7.5). Only what 1vest announced: an amount not confirmed is « Montant à
 * confirmer », never estimated here.
 */

export type CalendarKind =
  | 'capital_call'
  | 'distribution'
  | 'assembly'
  | 'redemption'
  | 'file_update'
  | 'debit'
export type CalendarStatus =
  | 'announced'
  | 'to_pay'
  | 'to_receive'
  | 'paid'
  | 'received'
  | 'held'
  | 'cancelled'
  | 'redemption_requested'
  | 'redemption_centralised'
  | 'redemption_executed'
  | 'redemption_partly_executed'
  | 'redemption_not_executed'
  | 'to_do'
  | 'debit_planned'
  | 'debit_collected'
  | 'debit_suspended'
  | 'debit_rejected'

export type CalendarItem = {
  key: string
  kind: CalendarKind
  date: string
  status: CalendarStatus
  subjectId: string
  holder: { id: string; name: string }
  fund: { id: string; name: string; shortName: string | null } | null
  /** A debit's subscription (D1 (suite) v48 « votre souscription, part A »); null otherwise. */
  subscription?: { shareClass: string | null; signedOn: string | null } | null
  amount: number | null
  currency: string
  perUnit: string | null
  commitmentShareBp: number | null
  units: { scaled: number; decimals: number } | null
  tranche: number | null
  first: boolean
  example: boolean
  reason: string | null
}

export type CalendarEvent = {
  id: string
  kind: 'capital_call' | 'distribution' | 'assembly'
  eventStatus: 'announced' | 'confirmed' | 'paid' | 'held' | 'cancelled'
  status: CalendarStatus
  announcedOn: string
  dueDate: string
  example: boolean
  tranche: number | null
  first: boolean
  cancelReason: string | null
  cancelledAt: string | null
  confirmedAt: string | null
  fund: { id: string; name: string; shortName: string | null; legalForm: string | null }
  holder: { id: string; name: string }
  amount: number | null
  currency: string
  perUnit: string | null
  commitmentShareBp: number | null
  lines: {
    shareClass: { id: string; code: string; unitDecimals: number } | null
    origin: 'direct' | 'advised' | null
    unitsScaled: number | null
    commitmentAmount: number | null
    amount: number
  }[]
  commitment: { committed: number; calledBefore: number; calledWith: number } | null
  payments: {
    id: string
    status: string
    direction: string
    reference: string
    dedicatedIban: string | null
    expectedAmount: number
    /** The fund's BIC beside its dedicated IBAN, as fictitious (D1 v239 « BIC (fictif) »). */
    bic: string | null
    receivedAt: string | null
    sentAt: string | null
  }[]
  holdings: { shareClassId: string; code: string; unitsScaled: number }[]
  notice: { documentId: string; title: string; publishedAt: string | null } | null
}

export type CalendarQuery = {
  fundId?: string
  kind?: string
  holderId?: string
  from?: string
  to?: string
}

/** How many pages of 100 lines a calendar reads at most: a holder's dates are few. */
const PAGES = 10

async function get<T>(path: string, query: Record<string, string>): Promise<T | null> {
  const response = await callCore(`investor/${path}`, { ...(await caller()), query })
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  if (response.status !== 200) return null
  return (await response.json()) as T
}

/** The lines for one set of filters, keyed by their text so that `cache` holds them for the request. */
const itemsFor = cache(async (key: string) => {
  const query: Record<string, string> = { limit: '100' }
  for (const [name, v] of Object.entries(JSON.parse(key) as Record<string, string>))
    if (v) query[name] = v
  const items: CalendarItem[] = []
  let cursor: string | null = null
  for (let n = 0; n < PAGES; n++) {
    const asked: Record<string, string> = { ...query }
    if (cursor) asked.cursor = cursor
    const page: { items: CalendarItem[]; next: string | null } | null = await get('calendar', asked)
    if (!page) return n === 0 ? null : items
    items.push(...page.items)
    cursor = page.next
    if (!cursor) break
  }
  return items
})

/**
 * Every line of her calendar for the filters, page after page; null when `core` refuses. A
 * cancelled assembly leaves it: INV-29 keeps it, struck through with its reason (D1 (suite) v57
 * `AssembleesVotesEtats` 5, « It leaves the calendar and the home card »).
 */
export const calendarItems = async (q: CalendarQuery = {}) => {
  const items = await itemsFor(
    JSON.stringify({
      fundId: q.fundId ?? '',
      kind: q.kind ?? '',
      holderId: q.holderId ?? '',
      from: q.from ?? '',
      to: q.to ?? '',
    }),
  )
  return items && items.filter((i) => !leaves(i))
}

/** A cancelled assembly, which only INV-29 shows (D1 (suite) v57 5). */
export const leaves = (i: Pick<CalendarItem, 'kind' | 'status'>) =>
  i.kind === 'assembly' && i.status === 'cancelled'

/** An entity of her team with no date yet and a commitment still to sign (D1 `CalendrierInstit`). */
export type CalendarPending = {
  holder: { id: string; name: string }
  fund: { id: string; name: string }
}

/** The team's entities with no date yet: `core` gives them on the unfiltered first page. */
export const calendarPending = cache(async (): Promise<CalendarPending[]> => {
  const page: { pending?: CalendarPending[] } | null = await get('calendar', { limit: '1' })
  return page?.pending ?? []
})

/** INV-25: one event as she reads it; `holder` when her team reads several entities. */
export const calendarEvent = cache(async (id: string, holder?: string) => {
  if (!ID.test(id) || (holder && !ID.test(holder))) return null
  return get<CalendarEvent>(`calendar/${id}`, holder ? { holderId: holder } : {})
})

/** Foundations 7.5, as a word and its tone (D0 v46: « Annoncée » neutral, « À payer » warning). */
const TONES: Record<CalendarStatus, BadgeTone> = {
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
  // D1 (suite) v48 `CalendrierPrelevement`: « Prévu » is neutral, nothing to do.
  debit_planned: 'neutral',
  debit_collected: 'success',
  debit_suspended: 'warning',
  debit_rejected: 'error',
}

export const statusOf = (status: CalendarStatus, x: Texts) => ({
  tone: TONES[status],
  label: x.say(`inv.cal.status.${status}` as MessageKey),
})

/**
 * How many days a call still to pay is past its day (D1 v239 `EcheanceAppelRetard`: « En retard »,
 * « Dépassé de 7 jours »); 0 for anything else, and on its day.
 */
export function lateBy(status: CalendarStatus, date: string, today: string) {
  if (status !== 'to_pay') return 0
  const due = parisDay(date)
  if (due >= today) return 0
  return Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000)
}

/** « Distribution », « Appel de fonds, tranche 4 », « Rachat : centralisation ». */
export function kindOf(item: Pick<CalendarItem, 'kind' | 'tranche'>, x: Texts) {
  if (item.kind === 'capital_call' && item.tranche)
    return x.say('inv.cal.kind.capital_call.tranche', { n: item.tranche })
  return x.say(`inv.cal.kind.${item.kind}` as MessageKey)
}

/** What a file update is about: « Pièce d'identité à renouveler ». */
export const reasonOf = (reason: string | null, x: Texts) =>
  x.say(
    reason === 'review' || reason === 'appropriateness' || reason === 'identity'
      ? (`inv.cal.reason.${reason}` as MessageKey)
      : 'inv.cal.reason.other',
  )

/** An LP team (a grant on a client group): its calendar is a tab of Engagements (PRD 9.3). */
export const institutional = cache(async () =>
  ((await api.me())?.grants ?? []).some((g) => g.scope === 'client_group'),
)

/** The address's query, as it came: kept when a page sends to the other section's calendar. */
export function queryOf(params: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value])
      query.append(key, v)
  const text = query.toString()
  return text ? `?${text}` : ''
}

/** The calendar's address: a tab of Portefeuille, of Engagements for an LP team (PRD 9.3 [D]). */
export const PORTFOLIO_CALENDAR = '/portefeuille/calendrier'
export const COMMITMENTS_CALENDAR = '/engagements/calendrier'
/** INV-29 « Assemblées et votes », under « Engagements » (an LP team's, D1 v269). */
export const ASSEMBLIES = '/engagements/assemblees'
/** `?agenda=1`: the calendar's « Ajouter à mon agenda » as a page, on a phone (D1 `MCalendrierAgenda`). */
export const AGENDA_PAGE = '1'
/** An event's id, as `core` makes it: the only `retour` the page follows. */
const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/**
 * Where a phone's « Ajouter à mon agenda » leads, from INV-27 or INV-25 under `base`: from an
 * event (INV-25), the page goes back to it.
 */
export const agendaPage = (base: string, event?: string) =>
  `${base}?agenda=${AGENDA_PAGE}${event && EVENT_ID.test(event) ? `&retour=${event}` : ''}`
/** Where the page goes back to: the event it came from, if `retour` names one, or `base`. */
export const agendaBack = (base: string, retour: unknown) =>
  typeof retour === 'string' && EVENT_ID.test(retour)
    ? { back: `${base}/${retour}`, fromEvent: true }
    : { back: base, fromEvent: false }

/**
 * Where a line leads: the detail of an event (INV-25), her operations, her file. A meeting has no
 * detail of its own: an LP team's leads to « Assemblées et votes » (INV-29; D1 v269
 * `CalendrierInstit`, `AccueilInstit`), anyone else's to the calendar filtered on meetings.
 * A subscription's direct debit leads to its payment.
 */
export function hrefOf(item: CalendarItem, several: boolean, base = PORTFOLIO_CALENDAR) {
  if (item.kind === 'redemption') return '/portefeuille/operations'
  // A debit: the payment of its subscription, where the day and the mandate are (INV-57).
  if (item.kind === 'debit') return `/souscriptions/${item.subjectId}/reglement`
  // A piece that ends: its card on INV-101, whose « Remplacer la pièce » opens the update.
  // Under « Engagements » the file is an entity's, which has no page of its own yet (#582): the
  // group's view, which lists the entities, not the member's own file (a 404 for her).
  if (item.kind === 'file_update' && base === COMMITMENTS_CALENDAR) return '/groupe'
  if (item.kind === 'file_update')
    return item.reason === 'identity' ? '/profil/dossier#c-identity' : '/profil/dossier'
  if (item.kind === 'assembly')
    return base === COMMITMENTS_CALENDAR ? ASSEMBLIES : `${base}?type=assembly`
  return `${base}/${item.subjectId}${several ? `?titulaire=${item.holder.id}` : ''}`
}

/** One line as the kit's EventRow takes it (D1 `Calendrier`). */
export function rowOf(
  item: CalendarItem,
  x: Texts,
  several: boolean,
  base = PORTFOLIO_CALENDAR,
  today = todayOf(),
) {
  const subject = item.kind === 'file_update' ? reasonOf(item.reason, x) : (item.fund?.name ?? '')
  const debit = item.kind === 'debit' ? debitMeta(item, x) : undefined
  const n = item.units ? item.units.scaled / 10 ** item.units.decimals : null
  const amount =
    item.amount !== null
      ? x.money(item.amount, item.currency)
      : n !== null
        ? x.say(n === 1 ? 'inv.cal.units.one' : 'inv.cal.units', { units: unitsText(n, x) })
        : undefined
  const pending =
    item.kind !== 'assembly' &&
    item.kind !== 'file_update' &&
    item.status !== 'cancelled' &&
    item.amount === null
  return {
    id: item.key,
    date: item.date,
    kind: kindOf(item, x),
    subject,
    before: several ? item.holder.name : undefined,
    reason: debit ?? (item.status === 'cancelled' && item.reason ? item.reason : undefined),
    status:
      lateBy(item.status, item.date, today) > 0
        ? { tone: 'error' as const, label: x.say('inv.cal.status.late') }
        : statusOf(item.status, x),
    amount,
    detail:
      item.kind === 'capital_call' && item.status === 'to_pay'
        ? x.say('inv.cal.by_transfer')
        : undefined,
    toConfirm: pending,
    demo: item.example,
    off: item.status === 'cancelled',
    href: hrefOf(item, several, base),
  }
}

/**
 * What a debit's line says after its fund (D1 (suite) v48): « votre souscription, part A »; once
 * suspended, « en attente de votre nouveau mandat »; sent back, « réglez par virement ».
 */
function debitMeta(item: CalendarItem, x: Texts) {
  if (item.status === 'debit_suspended') return x.say('inv.cal.debit.suspended')
  if (item.status === 'debit_rejected') return x.say('inv.cal.debit.rejected')
  const code = item.subscription?.shareClass
  return code
    ? x.say('inv.cal.debit.subscription.class', { code })
    : x.say('inv.cal.debit.subscription')
}

/** The month's short label in a cell of the month view: « Rachat » for « Rachat : centralisation ». */
export const shortOf = (item: CalendarItem, x: Texts) =>
  x.say(`inv.cal.short.${item.kind}` as MessageKey)

/** Today in Paris, `YYYY-MM-DD`: a date of that day is still « À venir ». */
export const todayOf = (now = new Date()) => parisDay(now.toISOString())

/** « Décembre 2026 »: a group's title, the month written out with its year. */
export function monthTitle(month: string, x: Texts) {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const name = new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15)))
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The lines by month, in the order given: « Décembre 2026 » then its lines. */
export function byMonth<T extends { date: string }>(items: T[]) {
  const groups: { month: string; items: T[] }[] = []
  for (const item of items) {
    const month = parisDay(item.date).slice(0, 7)
    const last = groups.at(-1)
    if (last?.month === month) last.items.push(item)
    else groups.push({ month, items: [item] })
  }
  return groups
}

const STILL_AHEAD: readonly CalendarStatus[] = ['to_pay', 'debit_planned', 'debit_suspended']

/**
 * The coming lines in the order of their dates, and the past ones the most recent first (D0 v46):
 * a line of today is still coming.
 */
export function split(items: CalendarItem[], today: string) {
  // A sum still to pay past its day is still hers to do: it stays with what is to come, « En
  // retard » (D1 v239 `EcheanceAppelRetard`).
  // A debit not collected yet, or waiting for a new mandate, stays to come too (D1 (suite) v48).
  const ahead = (i: CalendarItem) => parisDay(i.date) >= today || STILL_AHEAD.includes(i.status)
  const coming = items.filter(ahead)
  const past = items.filter((i) => !ahead(i)).reverse()
  return { coming, past }
}

/** « FR76 •••• •••• •••• •••• •••• 017 » (D1 `Echeance`): its country, check digits and last three. */
export function maskedIban(iban: string) {
  const compact = iban.replace(/\s+/g, '').toUpperCase()
  if (compact.length < 8) return compact
  const hidden = compact.length - 7
  const dots = Array.from({ length: Math.ceil(hidden / 4) }, () => '••••').join(' ')
  return `${compact.slice(0, 4)} ${dots} ${compact.slice(-3)}`
}

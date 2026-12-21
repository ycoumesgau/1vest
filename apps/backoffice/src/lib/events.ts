import type { Words } from './formats'

/**
 * BO-82 « Échéances » (D3 v145 `BO-82-*`, lot 7, #439): the fund events the middle office
 * announces, confirms, pays, holds or cancels, as `core` gives them
 * (`GET /v1/backoffice/fund-events`, `fund-events/{id}`), and how they read on the page. The
 * application proposes no event and computes no amount of itself: each comes from the person.
 */

export type EventKind = 'capital_call' | 'distribution' | 'assembly'
export type EventStatus = 'announced' | 'confirmed' | 'paid' | 'held' | 'cancelled'
export const KINDS: readonly EventKind[] = ['capital_call', 'distribution', 'assembly']
export const STATUSES: readonly EventStatus[] = [
  'announced',
  'confirmed',
  'paid',
  'held',
  'cancelled',
]

export type EventAmount =
  | { basis: 'per_unit'; perUnit: string }
  | { basis: 'commitment_share'; commitmentShareBp: number }
  | null

type Named = { id: string; name: string }

export type FundEvent = {
  id: string
  fund: { id: string; name: string; shortName: string | null }
  shareClass: { id: string; code: string } | null
  kind: EventKind
  status: EventStatus
  announcedOn: string
  dueDate: string
  amount: EventAmount
  example: boolean
  holders: number | null
  total: number | null
  currency: string
  open: number
  late: number
  cancelReason: string | null
  concerned: number
  payments: number
  settled: number
  createdBy: { id: string; name: string | null } | null
  cancelledAt: string | null
}

export type Entitlement = {
  id: string
  holder: Named
  shareClass: { id: string; code: string; unitDecimals: number } | null
  origin: 'direct' | 'advised' | null
  unitsScaled: number | null
  commitmentId: string | null
  commitmentAmount: number | null
  amount: number
  currency: string
  payment: {
    id: string
    direction: 'incoming' | 'outgoing'
    status: string
    reference: string
    late: boolean
    method: 'transfer' | 'direct_debit'
    settledAt: string | null
  } | null
  noticeId: string | null
  adviser: Named | null
  firm: Named | null
  group: Named | null
}

export type EventDetail = FundEvent & {
  notice: {
    id: string
    title: string
    mimeType: string
    sizeBytes: number
    uploadedAt: string
    uploadedBy: Named | null
  } | null
  announcedAmount: EventAmount
  confirmedAt: string | null
  confirmedBy: Named | null
  closedAt: string | null
  /** Who paid it or marked it held. */
  closedBy: Named | null
  cancelledBy: Named | null
  noticesFiled: number
  entitlements: Entitlement[]
  convoked: { holder: Named; told: boolean; toldAt: string | null; group: Named | null }[]
}

export type PreviewLine = {
  holderId: string
  holderName: string
  shareClassId: string | null
  origin: 'direct' | 'advised' | null
  unitsScaled: number | null
  unitDecimals: number | null
  commitmentId: string | null
  commitmentAmount: number | null
  /** What earlier calls asked of the commitment (D3 v153 « Déjà appelé »); null per unit. */
  calledBefore: number | null
  amount: number
  adviser: Named | null
  firm: Named | null
  group: Named | null
}
export type Preview = {
  lines: PreviewLine[]
  holders: number
  total: number
  aboveCommitment: string[]
}

const decimal = (s: string) => s.replace(',', '.').replace(/\s/g, '')

/**
 * « 100,00 » as `core` reads an amount per unit (« 100.00 »), or « 10 » % as basis points of
 * each commitment (1 000): `null` when it is not a positive number, to six decimals per unit and
 * two per percent.
 */
export function amountOfInput(kind: EventKind, typed: string): EventAmount {
  const value = decimal(typed.trim())
  if (kind === 'distribution') {
    if (!/^\d+(\.\d{1,6})?$/.test(value) || Number(value) <= 0) return null
    return { basis: 'per_unit', perUnit: value }
  }
  if (kind === 'capital_call') {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) return null
    const bp = Math.round(Number(value) * 100)
    return bp > 0 && bp <= 10_000 ? { basis: 'commitment_share', commitmentShareBp: bp } : null
  }
  return null
}

/** « JJ/MM/AAAA » as an ISO day, or `null` when it is no day of the calendar. */
export function dayOfInput(typed: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim())
  if (!m) return null
  const [, d, mo, y] = m
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const date = new Date(`${iso}T12:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso
}

/** « 50,00 € par part », « 10 % de l'engagement », « Sans montant », « Montant à confirmer ». */
export function amountLabel(
  e: Pick<FundEvent, 'kind' | 'amount'>,
  w: Pick<Words, 'say' | 'locale'>,
  toConfirm = 'bo.ev.amount.toConfirm',
) {
  if (e.kind === 'assembly') return w.say('bo.ev.amount.none')
  if (!e.amount) return w.say(toConfirm)
  if (e.amount.basis === 'per_unit') {
    const amount = new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(Number(e.amount.perUnit))
    return w.say('bo.ev.amount.perUnit', { amount })
  }
  return w.say('bo.ev.amount.share', { pct: percent(e.amount.commitmentShareBp, w) })
}

/** « 10 % », from basis points. */
export function percent(bp: number, w: Pick<Words, 'locale'>) {
  return new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(bp / 10_000)
}

/** « Part A », « Toutes les parts ». */
export function classLabel(e: Pick<FundEvent, 'shareClass'>, w: Pick<Words, 'say'>) {
  return e.shareClass
    ? w.say('bo.ev.class.one', { code: e.shareClass.code })
    : w.say('bo.ev.class.all')
}

/** « Distribution du 04/12/2026 ». */
export function titleOf(e: Pick<FundEvent, 'kind' | 'dueDate'>, w: Pick<Words, 'say' | 'date'>) {
  return w.say(`bo.ev.title.${e.kind}`, { date: w.date(e.dueDate) })
}

/** « la distribution du 04/12/2026 », « la distribution annulée du … », for a link's name. */
export function nameOf(
  e: Pick<FundEvent, 'kind' | 'dueDate' | 'status'>,
  w: Pick<Words, 'say' | 'date'>,
) {
  return w.say(`bo.ev.sr.${e.kind}${e.status === 'cancelled' ? '.cancelled' : ''}`, {
    date: w.date(e.dueDate),
  })
}

/** The tone of a status's badge (D3 v145: announced neutral, confirmed info, closed success). */
export function toneOf(status: EventStatus) {
  return status === 'confirmed'
    ? 'iv-badge--info'
    : status === 'paid' || status === 'held'
      ? 'iv-badge--success'
      : status === 'cancelled'
        ? 'iv-badge--plain'
        : ''
}

/** « Sarah B. », or « vous » when it is the session's own. */
export function byWhom(
  who: { id: string; name: string | null } | null,
  w: Pick<Words, 'me'>,
  short: (n: string) => string,
) {
  if (!who) return null
  if (w.me?.user.id === who.id) return 'me' as const
  return who.name ? short(who.name) : null
}

/** Whole days from `today` to `day` (both ISO days), negative when it is past. */
export function daysTo(day: string, today: string) {
  return Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  )
}

/** Today in Paris, as an ISO day. */
export function parisToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)
}

/** « Dans 22 jours », « Aujourd'hui », « Passée depuis 7 jours », « Il y a 2 jours ». */
export function whenLine(
  e: Pick<FundEvent, 'kind' | 'dueDate'>,
  today: string,
  w: Pick<Words, 'say'>,
) {
  const n = daysTo(e.dueDate, today)
  if (n === 0) return w.say('bo.ev.when.today')
  if (n > 0) return w.say(n === 1 ? 'bo.ev.when.in.one' : 'bo.ev.when.in', { n })
  const past = e.kind === 'assembly' ? 'bo.ev.when.ago' : 'bo.ev.when.past'
  return w.say(-n === 1 ? `${past}.one` : past, { n: -n })
}

/** Plural by count: `{key}.one` for one, `{key}` otherwise. */
const count = (key: string, n: number, w: Pick<Words, 'say'>, values = {}) =>
  w.say(n === 1 ? `${key}.one` : key, { n, ...values })

/**
 * The line under a status in the list (D3 v145 `BO-82-echeances`): what waits on it, or what was
 * done: « 1 paiement en retard », « 1 paiement rapproché sur 3 », « 4 paiements à envoyer »,
 * « À marquer comme tenue », « Le 02/11/2026, par Sarah B. », « Le 26/10/2026, avec un motif »…
 * A list always names the person, the signed-in one too (D3 v156 `BO-82-echeance-etats-suite` 14).
 */
export function stateLine(
  e: FundEvent,
  today: string,
  w: Pick<Words, 'say' | 'date' | 'me'>,
  short: (n: string) => string,
) {
  if (e.status === 'cancelled')
    return e.cancelledAt ? w.say('bo.ev.line.cancelled', { date: w.date(e.cancelledAt) }) : ''
  if (e.status === 'held') return ''
  if (e.status === 'paid')
    return e.kind === 'capital_call'
      ? count('bo.ev.line.matched', e.settled, w)
      : count('bo.ev.line.sent', e.settled, w)
  if (e.status === 'confirmed') {
    if (e.late > 0) return count('bo.ev.line.late', e.late, w)
    if (e.kind === 'capital_call')
      return e.settled === 0
        ? w.say('bo.ev.line.settled.none', { of: e.payments })
        : count('bo.ev.line.settled', e.settled, w, { of: e.payments })
    return count('bo.ev.line.toSend', e.open, w)
  }
  // Announced. An assembly is to mark as held from its day on, as `core` allows it (the session's
  // decision: D3 v156 draws no « Clore » before the day, and `core` refuses only before it).
  if (e.kind === 'assembly' && daysTo(e.dueDate, today) <= 0) return w.say('bo.ev.line.toHold')
  const by = e.createdBy?.name ? short(e.createdBy.name) : null
  const date = w.date(e.announcedOn)
  return by
    ? w.say('bo.ev.line.announced.by', { date, name: by })
    : w.say('bo.ev.line.announced', { date })
}

/** The units of a line, as a number (`unitsScaled` over `10^decimals`). */
export const unitsOf = (unitsScaled: number | null, decimals: number | null) =>
  unitsScaled === null ? 0 : unitsScaled / 10 ** (decimals ?? 3)

/** « 96 », « 12,5 »: units as a number of the page's language. */
export function unitsLabel(units: number, w: Pick<Words, 'locale'>) {
  return new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 3,
  }).format(units)
}

/** « 180 Ko ». */
export function sizeLabel(bytes: number, w: Pick<Words, 'say' | 'locale'>) {
  const n = (v: number) =>
    new Intl.NumberFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
      maximumFractionDigits: v < 10 ? 1 : 0,
    }).format(v)
  return bytes >= 1024 * 1024
    ? w.say('bo.ev.size.mb', { n: n(bytes / (1024 * 1024)) })
    : w.say('bo.ev.size.kb', { n: n(Math.max(1, bytes / 1024)) })
}

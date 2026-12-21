import type { FundEvent } from './events'
import type { FileReviews } from './reviews'

/**
 * BO-12 « Pilotage » (D3 v162 `BO-12-pilotage`): what `core` counts (`GET steering`), and what
 * the page draws of the other screens' reads (BO-45, BO-82, BO-84).
 */
export type Owner = 'client' | 'adviser' | 'sales' | 'middle_office' | 'compliance'
export type Steering = {
  asOf: string
  period: { from: string; to: string }
  statuses: { status: string; channel: 'retail' | 'institutional'; count: number; amount: number }[]
  collection: {
    byFund: { fundId: string; name: string; amount: number }[]
    byChannel: { channel: 'advised' | 'direct' | 'institutional'; amount: number }[]
  }
  delays: { status: string; days: number; orders: number }[]
  signatureToUnits: { days: number; orders: number } | null
  stuck: { owner: Owner; count: number; oldestDays: number }[]
  requests: { perSubscription: number | null; reasons: { code: string; count: number }[] }
  /** The blocks every staff role reads here (PRD BO-12), whose own screens keep their roles. */
  events: ComingEvent[]
  files: Pick<FileReviews, 'upToDate' | 'byReviewDate'>
  retrocessions: RetroFigures
}

/** An event to come as BO-12 reads it: neither who announced it nor a cancellation's reason. */
export type ComingEvent = Omit<FundEvent, 'createdBy' | 'cancelReason' | 'cancelledAt'>

/** A set of statements: how many, and their amount before tax, in minor units. */
type Tally = { count: number; amount: number }

/** « Rétrocessions » as `core` sums the last quarter issued: no statement, no firm. */
export type RetroFigures = {
  period: { start: string; end: string } | null
  due: Tally & { oldestIssuedOn: string | null }
  held: Tally & { oldestIssuedOn: string | null }
  paid: Tally & { lastPaidOn: string | null }
  issued: Tally
}

export const PERIODS = ['mois', '30j', 'trimestre', 'annee'] as const
export type Period = (typeof PERIODS)[number]

/** The period's first and last days (Paris), today the last: the month, 30 days, the quarter, the year. */
export function periodDays(period: Period, today: string) {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const pad = (n: number) => String(n).padStart(2, '0')
  switch (period) {
    case '30j': {
      const d = new Date(`${today}T12:00:00Z`)
      d.setUTCDate(d.getUTCDate() - 29)
      return { from: d.toISOString().slice(0, 10), to: today }
    }
    case 'trimestre':
      return { from: `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`, to: today }
    case 'annee':
      return { from: `${y}-01-01`, to: today }
    default:
      return { from: `${y}-${pad(m)}-01`, to: today }
  }
}

/** The rows D3 draws even at zero, in the order of the journey; any other status that holds orders follows its group. */
export const RETAIL_ROWS = [
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
  'refused_or_cancelled',
]
const INSTITUTIONAL_ORDER = [
  'initiated',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
  'signed',
  'commitment_confirmed',
  'refused_or_cancelled',
]
const INSTITUTIONAL_DRAWN = ['invited', 'kyb_in_progress', 'signed', 'commitment_confirmed']
const ENDED = ['units_issued', 'commitment_confirmed', 'refused_or_cancelled']

export type StatusRow = { status: string; count: number; amount: number; href: string }

/**
 * « Souscriptions par statut »: the retail rows, then the institutional ones, each a link to BO-20
 * filtered by its status, fund and channel; an ended row by the period too.
 */
export function statusRows(
  s: Steering,
  filters: { fundId: string; channel: string },
): { retail: StatusRow[]; institutional: StatusRow[] } {
  const href = (status: string) => {
    const q = new URLSearchParams({
      statut: status === 'refused_or_cancelled' ? 'rejected,cancelled' : status,
    })
    if (filters.fundId) q.set('fonds', filters.fundId)
    if (filters.channel) q.set('canal', filters.channel)
    if (ENDED.includes(status)) {
      q.set('du', s.period.from)
      q.set('au', s.period.to)
    }
    return `/souscriptions?${q.toString()}`
  }
  const rows = (channel: 'retail' | 'institutional', order: string[], drawn: string[]) =>
    order.flatMap((status) => {
      const found = s.statuses.find((r) => r.channel === channel && r.status === status)
      if (!found && !drawn.includes(status)) return []
      return [{ status, count: found?.count ?? 0, amount: found?.amount ?? 0, href: href(status) }]
    })
  return {
    retail: rows('retail', RETAIL_ROWS, RETAIL_ROWS),
    institutional: rows('institutional', INSTITUTIONAL_ORDER, INSTITUTIONAL_DRAWN),
  }
}

/** The roles of an order's owner that each row of « Ce qui est bloqué » groups, as `core` does. */
const OWNER_ROLES: Record<Owner, string[]> = {
  client: ['investor', 'lp_contact', 'lp_preparer', 'lp_signatory', 'initiator'],
  adviser: ['adviser'],
  sales: ['sales'],
  middle_office: ['middle_office'],
  compliance: ['compliance'],
}

/**
 * Where « Voir » of a stuck owner leads (D3: BO-20): the orders that wait on that owner, oldest
 * first, so that the stuck ones come at the top.
 */
export function stuckHref(owner: Owner) {
  const q = new URLSearchParams({ action: OWNER_ROLES[owner].join(','), tri: 'age' })
  return `/souscriptions?${q.toString()}`
}

/**
 * « Rétrocessions » of the last quarter run: due (no hold, not paid), on hold, paid; each with its
 * count, amount before tax and the age of its oldest, or the day of the last payment.
 */
export function retroRows(figures: RetroFigures | null, today: string) {
  const days = (day: string | null) =>
    day === null
      ? null
      : Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000)
  const none = { count: 0, amount: 0 }
  const due = figures?.due ?? { ...none, oldestIssuedOn: null }
  const held = figures?.held ?? { ...none, oldestIssuedOn: null }
  const paid = figures?.paid ?? { ...none, lastPaidOn: null }
  return {
    due: { count: due.count, amount: due.amount, days: days(due.oldestIssuedOn) },
    held: { count: held.count, amount: held.amount, days: days(held.oldestIssuedOn) },
    paid: { count: paid.count, amount: paid.amount, last: paid.lastPaidOn },
    issued: { ...(figures?.issued ?? none) },
  }
}

/**
 * « Échéances »: the calls with a late payment, then the events to come, soonest first; the fund
 * filter keeps its fund's.
 */
export function eventRows(coming: ComingEvent[], fundId: string) {
  // Capital calls and distributions (PRD BO-12): an assembly moves no money.
  const kept = coming.filter(
    (e) =>
      (e.kind === 'capital_call' || e.kind === 'distribution') &&
      e.status !== 'cancelled' &&
      (!fundId || e.fund.id === fundId),
  )
  return {
    late: kept.filter((e) => e.late > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    coming: kept
      .filter((e) => e.late === 0 && (e.status === 'announced' || e.status === 'confirmed'))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
  }
}

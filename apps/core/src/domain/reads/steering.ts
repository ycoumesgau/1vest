import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, eq, gte, inArray, isNull, lt, ne, or, type SQL, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { type ComingEvent, comingEvents } from '../events/reads'
import { parisDayStart } from '../outbox/outside'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { parisDay } from '../payments/calendar'
import { type RetroFigures, retroFigures } from '../remuneration/backoffice'
import { sheetCell } from '../remuneration/service'
import { reviewFigures } from './file-reviews'

/**
 * BO-12 « Pilotage » (back-office PRD; D3 v162 `BO-12-pilotage`): the figures of the
 * subscriptions over a period, a fund and a channel, each dated. Only what the domain holds is
 * counted: a block whose source is empty shows empty, never an example. The blocks that come
 * from another screen (fund events, files up to date, retrocessions) are served here to every
 * staff role, without a client or a firm named; that screen's own route keeps its roles.
 */

/** The statuses of a retail order, then an institutional one, in the order of the journey. */
export const RETAIL_STATUSES = [
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
] as const
export const INSTITUTIONAL_STATUSES = [
  'initiated',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
  'signed',
  'commitment_confirmed',
] as const
const ENDED = ['units_issued', 'commitment_confirmed', 'rejected', 'cancelled']
/** The statuses D3 draws a row for even at zero; the others show when an order holds them. */
export const DRAWN = [
  ...RETAIL_STATUSES,
  'refused_or_cancelled',
  'invited',
  'kyb_in_progress',
  'signed',
  'commitment_confirmed',
]

/**
 * The age past which an order still at a status is « bloqué » (calendar days), by status. The
 * PRD names « the threshold » and no screen sets it: a house parameter that an administrator
 * changes through the parameters' API (no screen of BO-94 shows it yet), with these values by
 * default (an order waits longer for a client than for a desk).
 */
export const STUCK_PARAMETER = 'steering.stuck_days'
export const STUCK_DEFAULT: Record<string, number> = {
  awaiting_investor: 7,
  awaiting_adviser: 5,
  awaiting_signature: 5,
  under_review: 4,
  info_requested: 7,
  approved: 10,
  funded: 5,
  initiated: 5,
  invited: 10,
  vehicle_selected: 10,
  kyb_in_progress: 15,
  compliance_approved: 7,
  signed: 4,
}

/** The parameter's check: a known open status, each a whole number of days from 1 to 365. */
export function invalidStuckDays(value: unknown): Record<string, string> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { value: 'object_of_statuses' }
  }
  for (const [status, days] of Object.entries(value)) {
    if (!Object.hasOwn(STUCK_DEFAULT, status)) return { [status]: 'unknown_status' }
    if (!Number.isInteger(days) || (days as number) < 1 || (days as number) > 365)
      return { [status]: 'days_1_to_365' }
  }
  return null
}

/** Who is expected to act, as « Ce qui est bloqué, et chez qui » groups them. */
export type Owner = 'client' | 'adviser' | 'sales' | 'middle_office' | 'compliance'
const OWNER_OF: Record<string, Owner> = {
  investor: 'client',
  lp_contact: 'client',
  lp_preparer: 'client',
  lp_signatory: 'client',
  initiator: 'client',
  adviser: 'adviser',
  sales: 'sales',
  middle_office: 'middle_office',
  compliance: 'compliance',
}

export type SteeringInput = {
  /** `YYYY-MM-DD`, Paris days, both included. */
  from?: string | null
  to?: string | null
  fundId?: string | null
  channel?: string | null
}

export type Steering = {
  asOf: string
  period: { from: string; to: string }
  /** Count and amount (minor units, euros) at each status; ended ones within the period. */
  statuses: { status: string; channel: 'retail' | 'institutional'; count: number; amount: number }[]
  /**
   * « Collecte »: the amounts of the orders ended with their units issued (or a commitment
   * confirmed) in the period, by fund and by channel.
   */
  collection: {
    byFund: { fundId: string; name: string; amount: number }[]
    byChannel: { channel: (typeof CHANNELS)[number]; amount: number }[]
  }
  /** Median days at each retail status, for the orders that left it within the period. */
  delays: { status: string; days: number; orders: number }[]
  /** Median days from the signature to the units issued, for the units issued in the period. */
  signatureToUnits: { days: number; orders: number } | null
  /** Orders past the threshold of their status, by who is expected to act. */
  stuck: { owner: Owner; count: number; oldestDays: number }[]
  /** Requests on the orders of the period, a mean; the most frequent refusals of a piece. */
  requests: { perSubscription: number | null; reasons: { code: string; count: number }[] }
  /**
   * The blocks BO-12 gives every staff role (PRD BO-12, « All »), whose own screens keep their
   * roles: « Échéances » (the events to come), « Dossiers à jour » (counts only) and
   * « Rétrocessions » (no firm named).
   */
  events: ComingEvent[]
  files: Awaited<ReturnType<typeof reviewFigures>>
  retrocessions: RetroFigures
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHANNELS = ['advised', 'direct', 'institutional'] as const
const MS_PER_DAY = 86_400_000

const median = (values: number[]) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}
/** Days, to the tenth under ten, whole above (« 1,5 j », « 12 j »). */
const days = (ms: number) => {
  const d = ms / MS_PER_DAY
  return d < 10 ? Math.round(d * 10) / 10 : Math.round(d)
}

/** A day of the calendar, written as it reads (`2026-02-31` is none). */
const realDay = (day: string) =>
  DAY.test(day) && new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) === day
const isDay = (day: string) => {
  try {
    return realDay(day)
  } catch {
    return false
  }
}

/**
 * The period asked, or the month so far (D3: « Du 01/11/2026 au 12/11/2026 »); a day that is
 * not one is refused.
 */
export function periodOf(input: SteeringInput, now: Date) {
  for (const k of ['from', 'to'] as const) {
    const day = input[k]
    if (day && !isDay(day)) return { refused: { [k]: 'invalid' } as Record<string, string> }
  }
  const today = parisDay(now)
  const to = input.to && input.to <= today ? input.to : today
  const from = input.from && input.from <= to ? input.from : `${to.slice(0, 8)}01`
  const start = parisDayStart(new Date(`${from}T12:00:00Z`))
  const end = parisDayStart(new Date(new Date(`${to}T12:00:00Z`).getTime() + MS_PER_DAY))
  return { from, to, start, end, refused: null }
}

async function stuckDays(db: Database): Promise<Record<string, number>> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, STUCK_PARAMETER))
  const held =
    row && invalidStuckDays(row.value) === null ? (row.value as Record<string, number>) : {}
  return { ...STUCK_DEFAULT, ...held }
}

/**
 * The orders the filters keep, drafts aside: a draft is no one's order yet. The figures keep the
 * guided journeys' display filter; the export does not (`2026-12-07-guided-journeys.md`: never
 * filtered, an export).
 */
function ordersWhere(input: SteeringInput, shownOnly = true): SQL[] | Record<string, string> {
  const where: SQL[] = [ne(t.subscription.status, 'draft')]
  if (input.fundId) {
    if (!UUID.test(input.fundId)) return { fundId: 'unknown' }
    where.push(eq(t.subscription.fundId, input.fundId))
  }
  if (input.channel) {
    if (!(CHANNELS as readonly string[]).includes(input.channel)) return { channel: 'unknown' }
    where.push(eq(t.subscription.channel, input.channel as (typeof CHANNELS)[number]))
  }
  // The display filter of the guided journeys (PRD 50, 6.2).
  const shown = and(visible([t.subscription.visitorId]), visibleHolder(t.subscription.holderId))
  if (shown && shownOnly) where.push(shown)
  return where
}

type Order = Awaited<ReturnType<typeof ordersOf>>[number]

/** Who an open order past its status's threshold waits on; null when it is not stuck. */
function stuckWith(o: Order, limits: Record<string, number>, now: Date): Owner | null {
  const limit = limits[o.status]
  if (ENDED.includes(o.status) || limit === undefined) return null
  if (now.getTime() - o.statusChangedAt.getTime() <= limit * MS_PER_DAY) return null
  const role = o.ownerRole === 'request_addressee' ? (o.addressee ?? 'investor') : o.ownerRole
  return OWNER_OF[role] ?? null
}

/** The orders the filters keep, with what every block reads of them. */
function ordersOf(db: Database, where: SQL[]) {
  return db
    .select({
      id: t.subscription.id,
      reference: t.subscription.reference,
      fundId: t.subscription.fundId,
      holderId: t.subscription.holderId,
      status: t.subscription.status,
      channel: t.subscription.channel,
      ownerRole: t.subscription.ownerRole,
      amount: t.subscription.amount,
      createdAt: t.subscription.createdAt,
      statusChangedAt: t.subscription.statusChangedAt,
      signedAt: t.subscription.signedAt,
      addressee: sql<string | null>`(SELECT r.addressee_role FROM app.request r
        WHERE r.subscription_id = ${t.subscription.id} AND r.status = 'open'
        ORDER BY r.created_at DESC LIMIT 1)`,
    })
    .from(t.subscription)
    .where(and(...where))
}

/**
 * `GET /v1/backoffice/steering?from&to&fundId&channel`: BO-12's own figures, for the staff.
 * Every figure is the domain's now (`asOf`); an empty source gives an empty block.
 */
export async function getSteering(
  db: Database,
  rights: Rights,
  input: SteeringInput = {},
  now = new Date(),
): Promise<Outcome<Steering>> {
  if (rights.audience !== 'backoffice' || rights.staffRoles.length === 0) return notFound()
  const where = ordersWhere(input)
  if (!Array.isArray(where)) return invalid(where)
  const period = periodOf(input, now)
  if (period.refused) return invalid(period.refused)
  const { from, to, start, end } = period
  const orders = await ordersOf(db, where)

  // « Souscriptions par statut »: what is open now; what ended, within the period.
  const statuses = new Map<
    string,
    { channel: 'retail' | 'institutional'; count: number; amount: number }
  >()
  for (const o of orders) {
    const ended = ENDED.includes(o.status)
    if (ended && (o.statusChangedAt < start || o.statusChangedAt >= end)) continue
    const key =
      o.status === 'rejected' || o.status === 'cancelled' ? 'refused_or_cancelled' : o.status
    const channel = o.channel === 'institutional' ? 'institutional' : 'retail'
    const k = key === 'refused_or_cancelled' ? `${channel}:${key}` : key
    const row = statuses.get(k) ?? { channel, count: 0, amount: 0 }
    row.count += 1
    row.amount += o.amount ?? 0
    statuses.set(k, row)
  }

  // « Collecte par fonds », « par canal »: what ended collected, in the period.
  const byFund = new Map<string, number>()
  const byChannel = new Map<string, number>(CHANNELS.map((c) => [c, 0]))
  for (const o of orders) {
    if (o.status !== 'units_issued' && o.status !== 'commitment_confirmed') continue
    if (o.statusChangedAt < start || o.statusChangedAt >= end) continue
    if (o.fundId) byFund.set(o.fundId, (byFund.get(o.fundId) ?? 0) + (o.amount ?? 0))
    byChannel.set(o.channel, (byChannel.get(o.channel) ?? 0) + (o.amount ?? 0))
  }
  const fundNames =
    byFund.size === 0
      ? []
      : await db
          .select({ id: t.fund.id, name: t.fund.name })
          .from(t.fund)
          .where(inArray(t.fund.id, [...byFund.keys()]))

  // « Délais »: the time at each status, from the timeline, for the orders that left it in the
  // period; and from the signature to the units issued.
  const retail = orders.filter((o) => o.channel !== 'institutional')
  const events =
    retail.length === 0
      ? []
      : await db
          .select({
            subjectId: t.timelineEvent.subjectId,
            status: sql<string | null>`${t.timelineEvent.after} ->> 'status'`,
            at: t.timelineEvent.occurredAt,
          })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'subscription'),
              inArray(
                t.timelineEvent.subjectId,
                retail.map((o) => o.id),
              ),
              sql`${t.timelineEvent.after} ? 'status'`,
              lt(t.timelineEvent.occurredAt, end),
            ),
          )
          .orderBy(t.timelineEvent.subjectId, t.timelineEvent.occurredAt)
  const spent = new Map<string, number[]>()
  const spentBy = new Map<string, Set<string>>()
  const toUnits: number[] = []
  let current: { id: string; status: string; at: Date } | null = null
  for (const e of events) {
    if (!e.status) continue
    if (current && current.id === e.subjectId && current.status !== e.status) {
      if (e.at >= start && (RETAIL_STATUSES as readonly string[]).includes(current.status)) {
        const list = spent.get(current.status) ?? []
        list.push(e.at.getTime() - current.at.getTime())
        spent.set(current.status, list)
        spentBy.set(current.status, (spentBy.get(current.status) ?? new Set()).add(e.subjectId))
      }
    }
    if (!current || current.id !== e.subjectId || current.status !== e.status) {
      current = { id: e.subjectId, status: e.status, at: e.at }
    }
  }
  for (const o of retail) {
    if (
      o.status === 'units_issued' &&
      o.signedAt &&
      o.statusChangedAt >= start &&
      o.statusChangedAt < end
    ) {
      toUnits.push(o.statusChangedAt.getTime() - o.signedAt.getTime())
    }
  }
  const delays = RETAIL_STATUSES.filter((s) => s !== 'units_issued').flatMap((status) => {
    const list = spent.get(status) ?? []
    const m = median(list)
    return m === null ? [] : [{ status, days: days(m), orders: spentBy.get(status)?.size ?? 0 }]
  })
  const signed = median(toUnits)

  // « Ce qui est bloqué, et chez qui »: open orders past their status's threshold; compliance's
  // part is its open tasks on an order past their due date.
  const limits = await stuckDays(db)
  // One order counts once for its owner, its oldest age kept (a late task and its status).
  const stuckOrders = new Map<Owner, Map<string, number>>()
  const add = (owner: Owner, id: string, age: number) => {
    const of = stuckOrders.get(owner) ?? new Map<string, number>()
    of.set(id, Math.max(of.get(id) ?? 0, age))
    stuckOrders.set(owner, of)
  }
  for (const o of orders) {
    const owner = stuckWith(o, limits, now)
    if (owner) add(owner, o.id, now.getTime() - o.statusChangedAt.getTime())
  }
  const ids = orders.map((o) => o.id)
  if (ids.length > 0) {
    const late = await db
      .select({ dueAt: t.task.dueAt, subscriptionId: t.task.subscriptionId })
      .from(t.task)
      .where(
        and(
          eq(t.task.status, 'open'),
          eq(t.task.role, 'compliance'),
          inArray(t.task.subscriptionId, ids),
          lt(t.task.dueAt, now),
        ),
      )
    // A late task is as old as its delay is past.
    for (const task of late) {
      if (task.subscriptionId && task.dueAt) {
        add('compliance', task.subscriptionId, now.getTime() - task.dueAt.getTime())
      }
    }
  }

  // « Demandes »: the requests on the orders in progress during the period, a mean; the
  // refusals of a piece in the period, by reason (on the filtered orders when a filter is set).
  const during = orders.filter(
    (o) => o.createdAt < end && !(ENDED.includes(o.status) && o.statusChangedAt < start),
  )
  let perSubscription: number | null = null
  if (during.length > 0) {
    const [asked] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.request)
      .where(
        and(
          inArray(
            t.request.subscriptionId,
            during.map((o) => o.id),
          ),
          ne(t.request.status, 'cancelled'),
          gte(t.request.createdAt, start),
          lt(t.request.createdAt, end),
        ),
      )
    perSubscription = Math.round(((asked?.n ?? 0) / during.length) * 10) / 10
  }
  // A piece of a kept order, or of its holder's file: one scope, filtered or not.
  const holders = [...new Set(orders.map((o) => o.holderId))].filter((h): h is string => !!h)
  const files =
    holders.length === 0
      ? []
      : (
          await db
            .select({ id: t.investorFile.id })
            .from(t.investorFile)
            .where(inArray(t.investorFile.holderId, holders))
        ).map((f) => f.id)
  const reasons =
    ids.length === 0
      ? []
      : await db
          .select({
            code: sql<string>`${t.timelineEvent.after} ->> 'code'`,
            count: sql<number>`count(*)::int`,
          })
          .from(t.timelineEvent)
          .innerJoin(t.requirement, eq(t.requirement.id, t.timelineEvent.subjectId))
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'requirement'),
              eq(t.timelineEvent.action, 'requirement.rejected'),
              sql`${t.timelineEvent.after} ? 'code'`,
              gte(t.timelineEvent.occurredAt, start),
              lt(t.timelineEvent.occurredAt, end),
              files.length === 0
                ? inArray(t.requirement.subscriptionId, ids)
                : or(
                    inArray(t.requirement.subscriptionId, ids),
                    and(
                      isNull(t.requirement.subscriptionId),
                      inArray(t.requirement.investorFileId, files),
                    ),
                  ),
            ),
          )
          .groupBy(sql`${t.timelineEvent.after} ->> 'code'`)
          .orderBy(sql`count(*) DESC`, sql`${t.timelineEvent.after} ->> 'code'`)

  // Three reads of other screens, side by side: their figures, no row of theirs.
  const [coming, fileFigures, retrocessions] = await Promise.all([
    comingEvents(db, now),
    reviewFigures(db, now),
    retroFigures(db),
  ])
  return ok({
    asOf: now.toISOString(),
    period: { from, to },
    statuses: [...statuses.entries()].map(([k, v]) => ({
      status: k.includes(':') ? (k.split(':')[1] as string) : k,
      ...v,
    })),
    collection: {
      byFund: fundNames
        .map((f) => ({ fundId: f.id, name: f.name, amount: byFund.get(f.id) ?? 0 }))
        .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
      byChannel: CHANNELS.map((channel) => ({ channel, amount: byChannel.get(channel) ?? 0 })),
    },
    delays,
    signatureToUnits: signed === null ? null : { days: days(signed), orders: toUnits.length },
    stuck: [...stuckOrders.entries()].map(([owner, of]) => ({
      owner,
      count: of.size,
      oldestDays: Math.floor(Math.max(...of.values()) / MS_PER_DAY),
    })),
    requests: { perSubscription, reasons },
    events: coming,
    files: fileFigures,
    retrocessions,
  })
}

/**
 * `GET /v1/backoffice/steering/sheet`: « Exporter la liste », the orders behind the figures (those
 * open now, those ended in the period) as CSV, with who each waits on when it is stuck.
 */
export async function steeringSheet(
  db: Database,
  rights: Rights,
  input: SteeringInput,
  locale: Locale,
  now = new Date(),
): Promise<Outcome<{ fileName: string; csv: string }>> {
  if (rights.audience !== 'backoffice' || rights.staffRoles.length === 0) return notFound()
  const where = ordersWhere(input, false)
  if (!Array.isArray(where)) return invalid(where)
  const period = periodOf(input, now)
  if (period.refused) return invalid(period.refused)
  const { from, to, start, end } = period
  const orders = (await ordersOf(db, where)).filter(
    (o) => !ENDED.includes(o.status) || (o.statusChangedAt >= start && o.statusChangedAt < end),
  )
  const funds = new Map(
    (orders.length === 0
      ? []
      : await db
          .select({ id: t.fund.id, name: t.fund.name })
          .from(t.fund)
          .where(
            inArray(t.fund.id, [
              ...new Set(orders.map((o) => o.fundId).filter((f): f is string => !!f)),
            ]),
          )
    ).map((f) => [f.id, f.name]),
  )
  const limits = await stuckDays(db)
  const euros = (minor: number | null) =>
    minor === null ? '' : (minor / 100).toFixed(2).replace('.', locale === 'fr' ? ',' : '.')
  const header = ['reference', 'fund', 'channel', 'status', 'amount', 'since', 'stuck'].map((k) =>
    text(`bo.pil.sheet.${k}` as MessageKey, locale),
  )
  const say = (key: string) => text(key as MessageKey, locale)
  const rows = orders
    .sort((a, b) => a.reference.localeCompare(b.reference))
    .map((o) => {
      const owner = stuckWith(o, limits, now)
      return [
        o.reference,
        (o.fundId && funds.get(o.fundId)) || '',
        say(`bo.pil.channel.${o.channel}`),
        say(`status.backoffice.${o.status}`),
        euros(o.amount),
        parisDay(o.statusChangedAt),
        owner ? say(`bo.pil.owner.${owner}`) : '',
      ]
    })
  return ok({
    fileName: `pilotage-${from}-${to}.csv`,
    csv: `${[header, ...rows].map((r) => r.map(sheetCell).join(';')).join('\r\n')}\r\n`,
  })
}

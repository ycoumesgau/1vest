import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { authorize, holderScope, type Rights, readsBlock } from '../access/authorize'
import { firmUnits } from '../access/firm-units'
import { APPROVED_FILE_STATUSES } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { nextUpdate, testsByProfile } from '../files/file-facts'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { parisDay } from '../payments/calendar'
import { holderNames, limitOf, type Page, type PageInput } from '../reads'
import type { EventKind, EventStatus } from './service'

/**
 * What a holder and an adviser read of what is dated for them (INV-27 « Calendrier », INV-10 and
 * PAR-10 « Prochaines échéances », PAR-25, PAR-27 « Agenda »; foundations 4.2, 7.5, 14): the fund
 * events 1vest announced on what they hold, the centralisation of a redemption asked, and the
 * next update of the investor file. Nothing is computed ahead: an event shows its amount once
 * confirmed, « Montant à confirmer » before (`amount` null). One line per holder and event, with
 * what that holder pays or receives; a firm reads only the stake it reads (open point 24 a, b).
 */

type FundEvent = typeof t.fundEvent.$inferSelect

export type CalendarKind = EventKind | 'redemption' | 'file_update' | 'debit'

/** Foundations 7.5, as each holder reads it. */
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
  /** A subscription's direct debit, planned on its day, then collected (foundations 9). */
  | 'debit_planned'
  | 'debit_collected'
  | 'debit_suspended'
  | 'debit_rejected'

export type CalendarItem = {
  /** Stable across reads: the kind, its subject and the holder. */
  key: string
  kind: CalendarKind
  /**
   * The day it falls on (Paris): the event's due date, a centralisation, a file's update due, the
   * day a debit is planned.
   */
  date: string
  status: CalendarStatus
  /** The fund event, the redemption request, the investor file, or the subscription debited. */
  subjectId: string
  /**
   * A person's gender, from her civility, to a firm only (PAR-27 « Camille Vasseur, suivie par … »,
   * « Olivier Santerre, suivi par … »); null for an entity, or to the holder herself.
   */
  holder: { id: string; name: string; gender: 'female' | 'male' | null }
  fund: { id: string; name: string; shortName: string | null } | null
  /**
   * A debit's subscription: its class (D1 « votre souscription, part A ») and the day it was
   * signed (D2 « souscription du 14/12/2026 »); null on any other line.
   */
  subscription: { shareClass: string | null; signedOn: string | null } | null
  /** Minor units: what this holder pays or receives (as the firm reads it); null « à confirmer ». */
  amount: number | null
  currency: string
  /** A distribution's euros per unit, once confirmed (PAR-27 « 50,00 € par part »). */
  perUnit: string | null
  /** A call's share of each commitment, in basis points, once confirmed. */
  commitmentShareBp: number | null
  /** A redemption asked in units: their number in the class's smallest fraction. */
  units: { scaled: number; decimals: number } | null
  /** A call's rank among the fund's calls not cancelled (« Appel de fonds, tranche 4 »). */
  tranche: number | null
  /** The fund's first distribution (PAR-27 « Première distribution »). */
  first: boolean
  /** Invented by the seed on a published fund: « Exemple de démonstration » (foundations 14). */
  example: boolean
  /** A file update's reason (`review`, a block's kind, `appropriateness`); a cancellation's. */
  reason: string | null
  /** PAR-27 « suivie par … »: the holder's referent adviser, to a firm only. */
  adviser: { id: string; name: string } | null
  /**
   * Her current file is restricted (foundations 6.3, 8.4), to a firm only: PAR-27 lists no fund
   * open for a distribution's amount (« Opérations restreintes jusqu'à la mise à jour du dossier »).
   */
  restricted: boolean
}

export type CalendarInput = PageInput & {
  /** `YYYY-MM-DD`, both inclusive. */
  from?: string | null
  to?: string | null
  holderId?: string | null
  fundId?: string | null
  kind?: string | null
  /** A firm: `mine` (holders the session's user is the referent of) or `all` (default). */
  scope?: string | null
  /** A firm: the referent adviser's user id. */
  adviserId?: string | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
/**
 * The BIC shown beside a call's dedicated IBAN (D1 v239 « BIC (fictif) »): no fund's real BIC is
 * stored, and the IBAN it goes with is visibly fictitious (rule 9), so it is too.
 */
const DEMO_BIC = 'DEMOFRPPXXX'
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const KINDS: readonly CalendarKind[] = [
  'capital_call',
  'distribution',
  'assembly',
  'redemption',
  'file_update',
  'debit',
]
/** The orders whose debit a calendar shows: signed, and not ended without units. */
const DEBIT_ORDERS = [
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
] as const
/** A redemption shows from its request received; one cancelled or still to confirm does not. */
const REDEMPTION_SHOWN = [
  'requested',
  'centralised',
  'executed',
  'partly_executed',
  'not_executed',
] as const

const validDay = (s: string) => DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))

function checked(input: CalendarInput, firm: boolean): Record<string, string> | null {
  const fields: Record<string, string> = {}
  for (const name of ['from', 'to'] as const) {
    const v = input[name]
    if (v && !(validDay(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v)))
      fields[name] = 'invalid'
  }
  if (input.from && input.to && !fields.from && !fields.to && input.from > input.to)
    fields.to = 'before_from'
  for (const name of ['holderId', 'fundId', 'adviserId'] as const) {
    const v = input[name]
    if (v && !ID.test(v)) fields[name] = 'invalid'
  }
  if (input.kind && !KINDS.includes(input.kind as CalendarKind)) fields.kind = 'invalid'
  if (input.scope && (!firm || !['mine', 'all'].includes(input.scope))) fields.scope = 'invalid'
  if (input.adviserId && !firm) fields.adviserId = 'invalid'
  return Object.keys(fields).length > 0 ? fields : null
}

type Scoped = {
  id: string
  name: string
  gender: 'female' | 'male' | null
  shown: boolean
  adviser: { id: string; name: string } | null
  restricted: boolean
}

const genderOf = (civility: string | null) =>
  civility === 'Mme' ? ('female' as const) : civility === 'M.' ? ('male' as const) : null

/** What every line says of its holder. */
const holderFields = (h: Scoped) => ({
  holder: { id: h.id, name: h.name, gender: h.gender },
  adviser: h.adviser,
  restricted: h.restricted,
})

/** The holders the session reads, narrowed by the filters of a firm (PAR-27). */
async function scopedHolders(db: Database, rights: Rights, input: CalendarInput) {
  const where: (SQL | undefined)[] = [holderScope(rights, 'holder.read')]
  if (input.holderId) where.push(eq(t.holder.id, input.holderId))
  // The display filter of the guided journeys (PRD 50, 6.2): the calendar of all one's clients
  // leaves out another visitor's; one client's own calendar is a detail, never filtered.
  else where.push(visible([t.holder.visitorId]))
  if (rights.audience === 'partner') {
    if (input.scope === 'mine') where.push(eq(t.holder.referentAdviserId, rights.userId))
    if (input.adviserId) where.push(eq(t.holder.referentAdviserId, input.adviserId))
  }
  const rows = await db
    .select({
      id: t.holder.id,
      shown: t.holder.directOrdersShown,
      referent: t.holder.referentAdviserId,
      referentName: t.appUser.displayName,
      civility: t.person.civility,
      fileStatus: t.investorFile.status,
    })
    .from(t.holder)
    .leftJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(
      t.investorFile,
      and(eq(t.investorFile.holderId, t.holder.id), eq(t.investorFile.isCurrent, 'yes')),
    )
    .where(and(...where))
  const names = await holderNames(
    db,
    rows.map((r) => r.id),
  )
  const firm = rights.audience === 'partner'
  return new Map<string, Scoped>(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        name: names.get(r.id) ?? '',
        gender: firm ? genderOf(r.civility) : null,
        shown: r.shown,
        adviser: firm && r.referent ? { id: r.referent, name: r.referentName ?? '' } : null,
        restricted: firm && r.fileStatus === 'restricted',
      },
    ]),
  )
}

/** An institutional commitment held by an entity and not yet signed (D1 `CalendrierInstit`). */
const UNSIGNED = [
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
  'awaiting_signature',
] as const

/** An entity with no dated line whose commitment is still to sign (« … est à signer »). */
export type CalendarPending = {
  holder: { id: string; name: string }
  fund: { id: string; name: string }
}

/**
 * The entities an LP team reads that have no line in its calendar and a commitment still to sign
 * (D1 `CalendrierInstit`: « Montclar Investissements SAS n'a pas encore d'échéance : son
 * engagement dans 1vest Scale-up Fund IV est à signer »). Only for the investor audience, and only
 * where the session reads the entity's subscriptions.
 */
async function pendingOf(
  db: Database,
  rights: Rights,
  scope: Map<string, Scoped>,
  dated: Set<string>,
): Promise<CalendarPending[]> {
  if (rights.audience !== 'investor') return []
  const idle = [...scope.keys()].filter((h) => !dated.has(h))
  if (idle.length === 0) return []
  const rows = await db
    .selectDistinct({ holderId: t.holder.id, fundId: t.fund.id, fundName: t.fund.name })
    .from(t.subscription)
    .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        inArray(t.subscription.holderId, idle),
        eq(t.subscription.channel, 'institutional'),
        inArray(t.subscription.status, [...UNSIGNED]),
        holderScope(rights, 'subscription.read'),
      ),
    )
    .orderBy(asc(t.fund.name))
  return rows.map((r) => ({
    holder: { id: r.holderId, name: scope.get(r.holderId)?.name ?? '' },
    fund: { id: r.fundId, name: r.fundName },
  }))
}

/**
 * The day a holder's line of an event is on: its due day, or, once she has received it or paid
 * it, the day her payments went (sent, or matched) when that came first, as the ledger dates
 * her operation; never « Reçu » ahead of its day, and never later than its day either. An event
 * paid whole with no payment of hers dated: the day it was closed, when that came first.
 */
function lineDay(e: FundEvent, line: Line, status: CalendarStatus): string {
  if (status !== 'received' && status !== 'paid') return e.dueDate
  const days = line.payments.flatMap((p) => (p.at ? [parisDay(p.at)] : [])).sort()
  const paid = days.at(-1) ?? (e.status === 'paid' && e.closedAt ? parisDay(e.closedAt) : null)
  return paid && paid < e.dueDate ? paid : e.dueDate
}

/**
 * What a holder reads of one event (foundations 7.5): a call to pay until its transfers are
 * matched, a distribution to receive until its payments are sent.
 */
function eventStatus(e: FundEvent, payments: { status: string }[]): CalendarStatus {
  if (e.status === 'cancelled') return 'cancelled'
  if (e.status === 'held') return 'held'
  if (e.status === 'announced') return 'announced'
  if (e.kind === 'capital_call')
    return e.status === 'paid' ||
      (payments.length > 0 && payments.every((p) => p.status === 'matched'))
      ? 'paid'
      : 'to_pay'
  return e.status === 'paid' || (payments.length > 0 && payments.every((p) => p.status === 'sent'))
    ? 'received'
    : 'to_receive'
}

type Line = {
  holderId: string
  amount: number | null
  /** Her payments, and when each went: sent (a distribution) or matched (a call). */
  payments: { status: string; at: Date | null }[]
}

/**
 * The holders of `scope` an event concerns, and what each pays or receives. Confirmed (or
 * cancelled after its confirmation), its entitlements say it: a firm counts only the `advised`
 * ones and the `direct` ones of a holder who shows her direct orders. Announced, the holders with
 * units in its classes (those a firm reads, for a firm) or, for a call or an assembly, a
 * commitment to its fund.
 */
async function linesOf(
  db: Database,
  rights: Rights,
  events: FundEvent[],
  scope: Map<string, Scoped>,
): Promise<Map<string, Line[]>> {
  const out = new Map<string, Line[]>()
  const holderIds = [...scope.keys()]
  if (events.length === 0 || holderIds.length === 0) return out
  const firm = rights.audience === 'partner'
  const ids = events.map((e) => e.id)
  const entitled = await db
    .select({
      eventId: t.eventEntitlement.fundEventId,
      holderId: t.eventEntitlement.holderId,
      origin: t.eventEntitlement.origin,
      amount: t.eventEntitlement.amount,
      paymentStatus: t.payment.status,
      sentAt: t.payment.sentAt,
      matchedAt: t.payment.matchedAt,
    })
    .from(t.eventEntitlement)
    .leftJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
    .where(
      and(
        inArray(t.eventEntitlement.fundEventId, ids),
        inArray(t.eventEntitlement.holderId, holderIds),
      ),
    )
  const anyEntitled = new Set(
    (
      await db
        .selectDistinct({ id: t.eventEntitlement.fundEventId })
        .from(t.eventEntitlement)
        .where(inArray(t.eventEntitlement.fundEventId, ids))
    ).map((r) => r.id),
  )
  const funds = [...new Set(events.map((e) => e.fundId))]
  const held = await db
    .select({
      holderId: t.position.holderId,
      shareClassId: t.position.shareClassId,
      fundId: t.shareClass.fundId,
      units: firm ? firmUnits : t.position.unitsScaled,
    })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .where(
      and(
        inArray(t.position.holderId, holderIds),
        inArray(t.shareClass.fundId, funds),
        gt(t.position.unitsScaled, 0),
      ),
    )
  const committed = await db
    .select({ holderId: t.commitment.holderId, fundId: t.commitment.fundId })
    .from(t.commitment)
    .where(and(inArray(t.commitment.holderId, holderIds), inArray(t.commitment.fundId, funds)))
  for (const e of events) {
    const lines = new Map<string, Line>()
    if (anyEntitled.has(e.id)) {
      for (const r of entitled) {
        if (r.eventId !== e.id) continue
        if (firm && r.origin === 'direct' && !scope.get(r.holderId)?.shown) continue
        const line = lines.get(r.holderId) ?? { holderId: r.holderId, amount: 0, payments: [] }
        line.amount = (line.amount ?? 0) + r.amount
        if (r.paymentStatus)
          line.payments.push({
            status: r.paymentStatus,
            at:
              r.paymentStatus === 'matched'
                ? r.matchedAt
                : r.paymentStatus === 'sent'
                  ? r.sentAt
                  : null,
          })
        lines.set(r.holderId, line)
      }
    } else {
      if (e.kind !== 'capital_call')
        for (const p of held)
          if (
            p.fundId === e.fundId &&
            (!e.shareClassId || p.shareClassId === e.shareClassId) &&
            Number(p.units) > 0
          )
            lines.set(p.holderId, { holderId: p.holderId, amount: null, payments: [] })
      if (e.kind !== 'distribution')
        for (const c of committed)
          if (c.fundId === e.fundId)
            lines.set(c.holderId, { holderId: c.holderId, amount: null, payments: [] })
    }
    // Nothing is shown of an amount not confirmed, nor of one cancelled.
    out.set(
      e.id,
      [...lines.values()].map((l) =>
        e.status === 'announced' || e.status === 'cancelled' || e.kind === 'assembly'
          ? { ...l, amount: null }
          : l,
      ),
    )
  }
  return out
}

/** Per call, its rank among its fund's calls not cancelled, by due date (« tranche 4 »). */
async function tranchesOf(db: Database, events: FundEvent[]) {
  const ranks = new Map<string, number>()
  const funds = [...new Set(events.filter((e) => e.kind === 'capital_call').map((e) => e.fundId))]
  if (funds.length === 0) return ranks
  const calls = await db
    .select({ id: t.fundEvent.id, fundId: t.fundEvent.fundId })
    .from(t.fundEvent)
    .where(
      and(
        inArray(t.fundEvent.fundId, funds),
        eq(t.fundEvent.kind, 'capital_call'),
        ne(t.fundEvent.status, 'cancelled'),
      ),
    )
    .orderBy(asc(t.fundEvent.dueDate), asc(t.fundEvent.createdAt), asc(t.fundEvent.id))
  const seen = new Map<string, number>()
  for (const c of calls) {
    const n = (seen.get(c.fundId) ?? 0) + 1
    seen.set(c.fundId, n)
    ranks.set(c.id, n)
  }
  return ranks
}

/**
 * The distributions that are their fund's first: no distribution of the fund written before
 * their day, and no earlier one announced and not cancelled.
 */
async function firstsOf(db: Database, events: FundEvent[]) {
  const firsts = new Set<string>()
  const dists = events.filter((e) => e.kind === 'distribution' && e.status !== 'cancelled')
  for (const e of dists) {
    const [before] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.operation)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
      .where(
        and(
          eq(t.shareClass.fundId, e.fundId),
          eq(t.operation.type, 'distribution'),
          sql`${t.operation.valueDate} < ${e.dueDate}`,
        ),
      )
    const [earlier] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.fundEvent)
      .where(
        and(
          eq(t.fundEvent.fundId, e.fundId),
          eq(t.fundEvent.kind, 'distribution'),
          ne(t.fundEvent.status, 'cancelled'),
          ne(t.fundEvent.id, e.id),
          or(
            sql`${t.fundEvent.dueDate} < ${e.dueDate}`,
            and(eq(t.fundEvent.dueDate, e.dueDate), sql`${t.fundEvent.id} < ${e.id}`),
          ),
        ),
      )
    if (Number(before?.n ?? 0) === 0 && Number(earlier?.n ?? 0) === 0) firsts.add(e.id)
  }
  return firsts
}

const fundOf = (r: { fundName: string; fundShortName: string | null }, id: string) => ({
  id,
  name: r.fundName,
  shortName: r.fundShortName,
})

/** The fund events on what the holders of `scope` hold, as calendar lines. */
async function eventItems(
  db: Database,
  rights: Rights,
  scope: Map<string, Scoped>,
  input: CalendarInput,
): Promise<CalendarItem[]> {
  const holderIds = [...scope.keys()]
  if (holderIds.length === 0) return []
  // The funds the holders hold, are committed to, or were entitled in.
  const concerned = sql`(${t.fundEvent.fundId} IN (
      SELECT sc.fund_id FROM app.position p JOIN app.share_class sc ON sc.id = p.share_class_id
       WHERE p.holder_id IN (${sql.join(
         holderIds.map((h) => sql`${h}::uuid`),
         sql`, `,
       )}) AND p.units_scaled > 0)
    OR ${t.fundEvent.fundId} IN (SELECT c.fund_id FROM app.commitment c
       WHERE c.holder_id IN (${sql.join(
         holderIds.map((h) => sql`${h}::uuid`),
         sql`, `,
       )}))
    OR ${t.fundEvent.id} IN (SELECT n.fund_event_id FROM app.event_entitlement n
       WHERE n.holder_id IN (${sql.join(
         holderIds.map((h) => sql`${h}::uuid`),
         sql`, `,
       )})))`
  // A line paid before its day (BO-80 or BO-82 ahead of it, as a guided journey does) is on
  // the day its payments went (`lineDay`), never after its due day: the base asks the earliest
  // day any line of an event can be on, and each line is kept below on its own day.
  const earliest = sql`least(${t.fundEvent.dueDate},
    (${t.fundEvent.closedAt} AT TIME ZONE 'Europe/Paris')::date,
    (SELECT min((coalesce(p.sent_at, p.matched_at) AT TIME ZONE 'Europe/Paris')::date)
       FROM app.event_entitlement n JOIN app.payment p ON p.entitlement_id = n.id
      WHERE n.fund_event_id = ${t.fundEvent.id}))`
  const rows = await db
    .select({ event: t.fundEvent, fundName: t.fund.name, fundShortName: t.fund.shortName })
    .from(t.fundEvent)
    .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
    .where(
      and(
        concerned,
        input.fundId ? eq(t.fundEvent.fundId, input.fundId) : undefined,
        input.kind ? eq(t.fundEvent.kind, input.kind as EventKind) : undefined,
        input.from ? sql`${t.fundEvent.dueDate} >= ${input.from}` : undefined,
        input.to ? sql`${earliest} <= ${input.to}` : undefined,
      ),
    )
  const events = rows.map((r) => r.event)
  const [lines, tranches, firsts] = await Promise.all([
    linesOf(db, rights, events, scope),
    tranchesOf(db, events),
    firstsOf(db, events),
  ])
  const items: CalendarItem[] = []
  for (const r of rows) {
    const e = r.event
    for (const line of lines.get(e.id) ?? []) {
      const holder = scope.get(line.holderId)
      if (!holder) continue
      const confirmed = line.amount !== null
      const status = eventStatus(e, line.payments)
      const date = lineDay(e, line, status)
      if ((input.from && date < input.from) || (input.to && date > input.to)) continue
      items.push({
        key: `${e.kind}:${e.id}:${line.holderId}`,
        kind: e.kind,
        date,
        status,
        subjectId: e.id,
        ...holderFields(holder),
        fund: fundOf(r, e.fundId),
        subscription: null,
        amount: line.amount,
        currency: 'EUR',
        perUnit: confirmed && e.amountBasis === 'per_unit' ? e.perUnit : null,
        commitmentShareBp:
          confirmed && e.amountBasis === 'commitment_share' ? e.commitmentShareBp : null,
        units: null,
        tranche: tranches.get(e.id) ?? null,
        first: firsts.has(e.id),
        example: e.example,
        reason: e.status === 'cancelled' ? e.cancelReason : null,
      })
    }
  }
  return items
}

/**
 * The centralisations of the redemptions the holders asked (foundations 7.5), on the day their
 * request is taken into, once that day is known. A firm reads those it prepared, as PAR-21 and
 * PAR-25 do (`reads/redemptions.ts`, #562): one she asked herself takes her direct units, hers.
 */
async function redemptionItems(
  db: Database,
  rights: Rights,
  scope: Map<string, Scoped>,
  input: CalendarInput,
): Promise<CalendarItem[]> {
  if (input.kind && input.kind !== 'redemption') return []
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (rights.audience === 'partner' && firms.length === 0) return []
  const holderIds = [...scope.keys()]
  if (holderIds.length === 0) return []
  const rows = await db
    .select({
      r: t.redemptionRequest,
      decimals: t.shareClass.unitDecimals,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
    })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(
        inArray(t.redemptionRequest.holderId, holderIds),
        rights.audience === 'partner'
          ? inArray(t.redemptionRequest.adviserFirmId, firms)
          : undefined,
        inArray(t.redemptionRequest.status, [...REDEMPTION_SHOWN]),
        isNotNull(t.redemptionRequest.cutOffDate),
        visible([t.redemptionRequest.visitorId]),
        input.fundId ? eq(t.fund.id, input.fundId) : undefined,
        input.from ? sql`${t.redemptionRequest.cutOffDate} >= ${input.from}` : undefined,
        input.to ? sql`${t.redemptionRequest.cutOffDate} <= ${input.to}` : undefined,
      ),
    )
  return rows.flatMap(({ r, decimals, ...f }) => {
    const holder = scope.get(r.holderId)
    if (!holder || !r.cutOffDate) return []
    return [
      {
        key: `redemption:${r.id}:${r.holderId}`,
        kind: 'redemption' as const,
        date: r.cutOffDate,
        status: `redemption_${r.status}` as CalendarStatus,
        subjectId: r.id,
        ...holderFields(holder),
        fund: fundOf(f, f.fundId),
        subscription: null,
        // Executed, what was paid (in part when capped); before, a request by amount gives its
        // amount, one in units « Montant à confirmer » (#439: the firm's totals add it).
        amount:
          r.status === 'executed' || r.status === 'partly_executed'
            ? r.paidAmount
            : r.kind === 'amount'
              ? r.amount
              : null,
        currency: r.currency,
        perUnit: null,
        commitmentShareBp: null,
        units:
          r.kind === 'units' && r.unitsScaled !== null
            ? { scaled: r.unitsScaled, decimals: decimals ?? 3 }
            : null,
        tranche: null,
        first: false,
        example: false,
        reason: null,
      },
    ]
  })
}

/**
 * The direct debits of the holders' subscriptions (foundations 9; the owner on 14 December 2026:
 * « au moment où je vais être prélevé, il faudrait que je le sache dans mon calendrier »; D1
 * (suite) v48 `CalendrierPrelevement`), on the day the debit is planned: the due date a SEPA
 * creditor pre-notifies, the day the account is debited, never the day the order was signed. Only
 * a debit `core` planned, its mandate signed: nothing is estimated.
 *
 * - « Prévu » until collected, then « Prélevé » (collected or matched).
 * - « Suspendu »: its mandate ended with a change of account, waiting for the new one; at the day
 *   it was planned on before (the last `payment.expected` line that named one).
 * - « Non abouti »: sent back by the payer's bank; the holder's only, a firm's agenda drops it.
 * - A debit given up for a transfer, or on an order ended without its units, leaves the calendar.
 *
 * A firm reads the debits of the orders it advised (D2 v207 `PAR-27-prelevement`).
 */
async function debitItems(
  db: Database,
  rights: Rights,
  scope: Map<string, Scoped>,
  input: CalendarInput,
): Promise<CalendarItem[]> {
  if (input.kind && input.kind !== 'debit') return []
  if (rights.audience === 'partner' && rights.firms.length === 0) return []
  const holderIds = [...scope.keys()]
  if (holderIds.length === 0) return []
  const rows = await db
    .select({
      paymentId: t.payment.id,
      status: t.payment.status,
      rejectedAs: t.payment.rejectedAs,
      plannedOn: t.payment.plannedOn,
      mandate: t.payment.mandate,
      amount: t.payment.expectedAmount,
      currency: t.payment.currency,
      subscriptionId: t.subscription.id,
      holderId: t.subscription.holderId,
      signedAt: t.subscription.signedAt,
      classCode: t.shareClass.code,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
    })
    .from(t.payment)
    .innerJoin(t.subscription, eq(t.subscription.id, t.payment.subscriptionId))
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(
      and(
        inArray(t.subscription.holderId, holderIds),
        inArray(t.subscription.status, [...DEBIT_ORDERS]),
        // A firm reads the debits of the orders it advised: one its client made alone gives it no
        // line, shown or not (D2 v207 `PAR-27-prelevement`).
        rights.audience === 'partner'
          ? inArray(
              t.subscription.adviserFirmId,
              rights.firms.map((f) => f.adviserFirmId),
            )
          : undefined,
        eq(t.payment.direction, 'incoming'),
        eq(t.payment.method, 'direct_debit'),
        // « Non abouti » is the holder's line (D1 v48); a firm's agenda drops it (D2 v207).
        rights.audience === 'investor'
          ? or(
              inArray(t.payment.status, ['expected', 'received', 'matched']),
              and(eq(t.payment.status, 'rejected'), eq(t.payment.rejectedAs, 'debit_rejected')),
            )
          : inArray(t.payment.status, ['expected', 'received', 'matched']),
        visible([t.subscription.visitorId]),
        input.fundId ? eq(t.fund.id, input.fundId) : undefined,
      ),
    )
  const items: CalendarItem[] = []
  const reads = new Map<string, boolean>()
  for (const r of rows) {
    const holder = r.holderId ? scope.get(r.holderId) : undefined
    if (!holder) continue
    // Waiting for a new mandate: the day it was planned on before its mandate ended.
    const suspended = r.status === 'expected' && !r.plannedOn && !r.mandate
    const date = suspended ? await plannedBefore(db, r.paymentId) : r.plannedOn
    if (!date) continue
    if (input.from && date < input.from) continue
    if (input.to && date > input.to) continue
    let allowed = reads.get(r.subscriptionId)
    if (allowed === undefined) {
      allowed = (
        await authorize(db, rights, 'subscription.read', {
          kind: 'subscription',
          id: r.subscriptionId,
        })
      ).allowed
      reads.set(r.subscriptionId, allowed)
    }
    if (!allowed) continue
    items.push({
      key: `debit:${r.paymentId}:${holder.id}`,
      kind: 'debit',
      date,
      status:
        r.status === 'rejected'
          ? 'debit_rejected'
          : suspended
            ? 'debit_suspended'
            : r.status === 'expected'
              ? 'debit_planned'
              : 'debit_collected',
      subjectId: r.subscriptionId,
      ...holderFields(holder),
      fund: fundOf(r, r.fundId),
      subscription: {
        shareClass: r.classCode,
        signedOn: r.signedAt ? parisDay(r.signedAt) : null,
      },
      // A firm's agenda shows no amount for a debit (D2 v207): none leaves `core`.
      amount: rights.audience === 'partner' ? null : r.amount,
      currency: r.currency,
      perUnit: null,
      commitmentShareBp: null,
      units: null,
      tranche: null,
      first: false,
      example: false,
      reason: null,
    })
  }
  return items
}

/** The last day a payment was planned on, as its `payment.expected` lines wrote it. */
async function plannedBefore(db: Database, paymentId: string): Promise<string | null> {
  const [row] = await db
    .select({ on: sql<string | null>`${t.timelineEvent.before} ->> 'plannedOn'` })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'payment'),
        eq(t.timelineEvent.subjectId, paymentId),
        eq(t.timelineEvent.action, 'payment.expected'),
        sql`${t.timelineEvent.before} ->> 'plannedOn' IS NOT NULL`,
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  return row?.on && validDay(row.on) ? row.on : null
}

/**
 * The next update of each holder's approved file (INV-101's « Prochaine mise à jour »): its
 * review date, the end of validity of a block, or of the appropriateness test that stands.
 */
async function fileItems(
  db: Database,
  rights: Rights,
  scope: Map<string, Scoped>,
  input: CalendarInput,
): Promise<CalendarItem[]> {
  if (input.kind && input.kind !== 'file_update') return []
  if (input.fundId) return []
  const holderIds = [...scope.keys()]
  if (holderIds.length === 0) return []
  const files = await db
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      nextReviewAt: t.investorFile.nextReviewAt,
    })
    .from(t.investorFile)
    .where(
      and(
        inArray(t.investorFile.holderId, holderIds),
        eq(t.investorFile.isCurrent, 'yes'),
        inArray(t.investorFile.status, [
          ...APPROVED_FILE_STATUSES,
        ] as (typeof t.investorFileStatus.enumValues)[number][]),
      ),
    )
  const items: CalendarItem[] = []
  for (const f of files) {
    const decision = await authorize(db, rights, 'file.read', { kind: 'investor_file', id: f.id })
    if (!decision.allowed) continue
    const blocks = (
      await db
        .select({ kind: t.fileBlock.kind, validUntil: t.fileBlock.validUntil })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, f.id),
            sql`${t.fileBlock.supersededAt} IS NULL`,
            isNotNull(t.fileBlock.validUntil),
          ),
        )
    ).filter((b) => readsBlock(rights, b.kind))
    const next = nextUpdate(
      f.nextReviewAt,
      blocks,
      (await testsByProfile(db, f.holderId)).map((x) => x.validUntil),
    )
    const holder = scope.get(f.holderId)
    if (!next || !holder) continue
    if (input.from && next.dueOn < input.from) continue
    if (input.to && next.dueOn > input.to) continue
    items.push({
      key: `file_update:${f.id}:${f.holderId}`,
      kind: 'file_update',
      date: next.dueOn,
      status: 'to_do',
      subjectId: f.id,
      ...holderFields(holder),
      fund: null,
      subscription: null,
      amount: null,
      currency: 'EUR',
      perUnit: null,
      commitmentShareBp: null,
      units: null,
      tranche: null,
      first: false,
      example: false,
      reason: next.reason,
    })
  }
  return items
}

const cursorOf = (item: Pick<CalendarItem, 'date' | 'key'>) =>
  Buffer.from(`${item.date}|${item.key}`).toString('base64url')

function afterOf(cursor: string | null | undefined): { date: string; key: string } | null {
  if (!cursor) return null
  const [date, ...rest] = Buffer.from(cursor, 'base64url').toString().split('|')
  const key = rest.join('|')
  return date && validDay(date) && key ? { date, key } : null
}

/**
 * INV-27 and PAR-27: every dated line of the session's scope, by day then key, paged by cursor
 * as every list (`limit`, `cursor`); `from`, `to`, `holderId`, `fundId` and `kind` narrow it, and
 * for a firm `scope=mine` (its user's own clients) and `adviserId` (« Conseiller référent »).
 * Past lines stay, with their state (« Reçu », « Payé », « Tenue », « Annulée »).
 */
export async function listCalendar(
  db: Database,
  rights: Rights,
  input: CalendarInput = {},
): Promise<Outcome<Page<CalendarItem> & { pending: CalendarPending[] }>> {
  if (rights.audience === 'backoffice') return notFound()
  const fields = checked(input, rights.audience === 'partner')
  if (fields) return invalid(fields)
  if (input.cursor && !afterOf(input.cursor)) return invalid({ cursor: 'invalid' })
  const scope = await scopedHolders(db, rights, input)
  if (input.holderId && !scope.has(input.holderId)) return notFound()
  const kind = input.kind as CalendarKind | undefined
  const eventKinds = !kind || ['capital_call', 'distribution', 'assembly'].includes(kind)
  const all = [
    ...(eventKinds ? await eventItems(db, rights, scope, input) : []),
    ...(await redemptionItems(db, rights, scope, input)),
    ...(await fileItems(db, rights, scope, input)),
    ...(await debitItems(db, rights, scope, input)),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
  const after = afterOf(input.cursor)
  const rest = after
    ? all.filter((i) => i.date > after.date || (i.date === after.date && i.key > after.key))
    : all
  const limit = limitOf(input)
  const items = rest.slice(0, limit)
  const last = items.at(-1)
  // Only the unfiltered calendar says an entity has no date yet: a filter would make it false.
  const unfiltered =
    !input.holderId && !input.fundId && !input.kind && !input.from && !input.to && !input.cursor
  const pending = unfiltered
    ? await pendingOf(
        db,
        rights,
        scope,
        // A fund's date, not the next update of its file: « pas encore d'échéance » in a fund.
        new Set(
          all.filter((i) => i.kind !== 'file_update' && i.kind !== 'debit').map((i) => i.holder.id),
        ),
      )
    : []
  return ok({ items, next: rest.length > limit && last ? cursorOf(last) : null, pending })
}

/** A position's facts a detail shows beside the event (INV-25 « Votre position »). */
export type EventHolding = { shareClassId: string; code: string; unitsScaled: number }

export type CalendarEventDetail = {
  id: string
  kind: EventKind
  /** The event's own status (`announced`, `confirmed`…), and the holder's reading of it. */
  eventStatus: EventStatus
  status: CalendarStatus
  announcedOn: string
  dueDate: string
  example: boolean
  tranche: number | null
  first: boolean
  cancelReason: string | null
  /** When it was cancelled (« Annulée le … », D1 v239 `EcheanceAnnulee`). */
  cancelledAt: string | null
  /** When its amount was confirmed, even if cancelled since (« avant que son montant soit confirmé »). */
  confirmedAt: string | null
  fund: { id: string; name: string; shortName: string | null; legalForm: string | null }
  holder: { id: string; name: string }
  amount: number | null
  currency: string
  perUnit: string | null
  commitmentShareBp: number | null
  /** « Comment ce montant est calculé »: each entitlement of the holder (as the session reads). */
  lines: {
    shareClass: { id: string; code: string; unitDecimals: number } | null
    origin: 'direct' | 'advised' | null
    unitsScaled: number | null
    commitmentAmount: number | null
    amount: number
  }[]
  /**
   * A call's commitment, as it stands: committed, called before this call (its transfer matched)
   * and with it. Null for a distribution or an assembly.
   */
  commitment: { committed: number; calledBefore: number; calledWith: number } | null
  /** Its payments: a call's transfer instructions, a distribution's payment once sent. */
  payments: {
    id: string
    status: string
    direction: string
    reference: string
    dedicatedIban: string | null
    /** The fund's BIC beside a dedicated IBAN: visibly fictitious, as the IBAN (rule 9). */
    bic: string | null
    expectedAmount: number
    receivedAt: string | null
    sentAt: string | null
  }[]
  /** The units held today in the event's classes (« Parts détenues », before it is confirmed). */
  holdings: EventHolding[]
  /** The notice: the holder's own copy once filed, or none (« Aucun avis pour l'instant »). */
  notice: { documentId: string; title: string; publishedAt: string | null } | null
}

/**
 * INV-25 « Détail d'une échéance »: one event as one holder reads it. `holderId` names the
 * holder when the session reads several (an LP team); otherwise the one it concerns. An event
 * that concerns none of the session's holders is not found.
 */
export async function getCalendarEvent(
  db: Database,
  rights: Rights,
  id: string,
  input: { holderId?: string | null } = {},
): Promise<Outcome<CalendarEventDetail>> {
  if (rights.audience === 'backoffice') return notFound()
  if (!ID.test(id)) return notFound()
  if (input.holderId && !ID.test(input.holderId)) return invalid({ holderId: 'invalid' })
  const [row] = await db
    .select({
      event: t.fundEvent,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      legalForm: t.fund.legalForm,
    })
    .from(t.fundEvent)
    .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
    .where(eq(t.fundEvent.id, id))
  if (!row) return notFound()
  const e = row.event
  const scope = await scopedHolders(db, rights, { holderId: input.holderId ?? null })
  const lines = (await linesOf(db, rights, [e], scope)).get(e.id) ?? []
  const line = lines.sort((a, b) => a.holderId.localeCompare(b.holderId))[0]
  if (!line) return notFound()
  const holder = scope.get(line.holderId) as Scoped
  const firm = rights.audience === 'partner'
  const entitled = await db
    .select({
      ent: t.eventEntitlement,
      code: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
    })
    .from(t.eventEntitlement)
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.eventEntitlement.shareClassId))
    .where(
      and(eq(t.eventEntitlement.fundEventId, e.id), eq(t.eventEntitlement.holderId, holder.id)),
    )
    .orderBy(asc(t.eventEntitlement.origin), asc(t.eventEntitlement.id))
  const readable = entitled.filter((r) => !firm || r.ent.origin !== 'direct' || holder.shown)
  const allPayments =
    entitled.length === 0
      ? []
      : await db
          .select()
          .from(t.payment)
          .where(
            inArray(
              t.payment.entitlementId,
              entitled.map((r) => r.ent.id),
            ),
          )
          .orderBy(asc(t.payment.createdAt), asc(t.payment.id))
  const readableIds = new Set(readable.map((r) => r.ent.id))
  const payments = allPayments.filter((p) => readableIds.has(p.entitlementId as string))
  // An announced or cancelled event carries no amount (D1, foundations 7.5): not in the
  // commitment either.
  const confirmed = line.amount !== null
  let commitment: CalendarEventDetail['commitment'] = null
  if (e.kind === 'capital_call') {
    const commitments = await db
      .select({
        id: t.commitment.id,
        committed: t.commitment.committedAmount,
        called: t.commitment.calledAmount,
      })
      .from(t.commitment)
      .where(and(eq(t.commitment.holderId, holder.id), eq(t.commitment.fundId, e.fundId)))
    const committed = commitments.reduce((n, c) => n + c.committed, 0)
    const called = commitments.reduce((n, c) => n + (c.called ?? 0), 0)
    // `called` counts an entitlement of this call once its own transfer is matched.
    const matchedIds = new Set(
      allPayments.filter((p) => p.status === 'matched').map((p) => p.entitlementId),
    )
    const counted = entitled
      .filter((r) => matchedIds.has(r.ent.id))
      .reduce((n, r) => n + r.ent.amount, 0)
    const own = confirmed ? readable.reduce((n, r) => n + r.ent.amount, 0) : 0
    const before = called - counted
    commitment = { committed, calledBefore: before, calledWith: before + own }
  }
  const classes = e.shareClassId
    ? [e.shareClassId]
    : (
        await db
          .select({ id: t.shareClass.id })
          .from(t.shareClass)
          .where(eq(t.shareClass.fundId, e.fundId))
      ).map((c) => c.id)
  const holdings =
    e.kind === 'capital_call' || classes.length === 0
      ? []
      : await db
          .select({
            shareClassId: t.position.shareClassId,
            code: t.shareClass.code,
            unitsScaled: firm ? firmUnits : t.position.unitsScaled,
          })
          .from(t.position)
          .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
          .where(
            and(
              eq(t.position.holderId, holder.id),
              inArray(t.position.shareClassId, classes),
              gt(t.position.unitsScaled, 0),
            ),
          )
  let notice: CalendarEventDetail['notice'] = null
  if (e.noticeDocumentId && e.status !== 'announced') {
    const [source] = await db
      .select({ storageKey: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.id, e.noticeDocumentId))
    const [copy] = source
      ? await db
          .select({
            id: t.document.id,
            title: t.document.title,
            publishedAt: t.document.publishedAt,
            subscriptionId: t.document.subscriptionId,
          })
          .from(t.document)
          .where(
            and(
              eq(t.document.holderId, holder.id),
              eq(t.document.source, 'fund_event'),
              eq(t.document.storageKey, source.storageKey),
              isNull(t.document.deletedAt),
            ),
          )
          .orderBy(asc(t.document.createdAt))
          .limit(1)
      : []
    // A firm reads a copy filed on her direct order only when she shows her direct orders.
    if (copy && !(firm && copy.subscriptionId && !holder.shown))
      notice = {
        documentId: copy.id,
        title: copy.title,
        publishedAt: copy.publishedAt?.toISOString() ?? null,
      }
  }
  const [tranches, firsts] = await Promise.all([tranchesOf(db, [e]), firstsOf(db, [e])])
  return ok({
    id: e.id,
    kind: e.kind,
    eventStatus: e.status,
    status: eventStatus(e, line.payments),
    announcedOn: e.announcedOn,
    dueDate: e.dueDate,
    example: e.example,
    tranche: tranches.get(e.id) ?? null,
    first: firsts.has(e.id),
    cancelReason: e.status === 'cancelled' ? e.cancelReason : null,
    cancelledAt: e.status === 'cancelled' ? (e.cancelledAt?.toISOString() ?? null) : null,
    confirmedAt: e.confirmedAt?.toISOString() ?? null,
    fund: {
      id: e.fundId,
      name: row.fundName,
      shortName: row.fundShortName,
      legalForm: row.legalForm,
    },
    holder: { id: holder.id, name: holder.name },
    amount: line.amount,
    currency: 'EUR',
    perUnit: confirmed && e.amountBasis === 'per_unit' ? e.perUnit : null,
    commitmentShareBp:
      confirmed && e.amountBasis === 'commitment_share' ? e.commitmentShareBp : null,
    lines: confirmed
      ? readable.map((r) => ({
          shareClass: r.ent.shareClassId
            ? { id: r.ent.shareClassId, code: r.code ?? '', unitDecimals: r.unitDecimals ?? 3 }
            : null,
          origin: (r.ent.origin as 'direct' | 'advised' | null) ?? null,
          unitsScaled: r.ent.unitsScaled,
          commitmentAmount: r.ent.commitmentAmount,
          amount: r.ent.amount,
        }))
      : [],
    commitment,
    payments: confirmed
      ? payments.map((p) => ({
          id: p.id,
          status: p.status,
          direction: p.direction,
          reference: p.reference,
          dedicatedIban: p.dedicatedIban,
          bic: p.dedicatedIban ? DEMO_BIC : null,
          expectedAmount: p.expectedAmount,
          receivedAt: p.receivedAt?.toISOString() ?? null,
          sentAt: p.sentAt?.toISOString() ?? null,
        }))
      : [],
    holdings: holdings.map((h) => ({ ...h, unitsScaled: Number(h.unitsScaled) })),
    notice,
  })
}

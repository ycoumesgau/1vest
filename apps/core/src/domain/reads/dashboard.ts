import { and, desc, eq, gte, inArray, isNull, or, type SQL, sql } from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import { firmDirectUnits, firmUnits, firmUnitsOfP } from '../access/firm-units'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleEvent } from '../demo/visitors'
import { notFound, ok } from '../outcome'
import { firmSpotRequests } from '../remuneration/spot-check-answers'
import { COMPLIANCE_ONLY_LINES, holderNames, owns, readsRequestSubject, updateRead } from '.'
import { eligibleFor, seesClass } from './funds'
import { valueAt } from './returns'
import { firmReadsSwitchLine, joinedFirmAt, SWITCH_ACTIONS } from './switch'

/**
 * The adviser's dashboard (PAR-10; lot 1, #139), partner audience only: what waits on the
 * adviser, the subscriptions in progress by status, the clients whose file is due, the assets of
 * the clients by fund, and what moved since the last visit. The scope is the adviser's own
 * clients (`mine`, the default) or the whole firm (`firm`, « Tout le cabinet »): either way,
 * only holders the session reads (`holderScope`), and every subscription, request and document
 * is checked by `authorize` before it counts. « Prochaines échéances » is P1 (#136): not here.
 */

export type DashboardScope = 'mine' | 'firm'

const DAY = 86_400_000
/**
 * A client is to remind once an order has waited on them this long. PAR-26 spaces reminders by
 * 48 hours per person; the reminders sent are not recorded yet (PAR-26 is P1), so the same 48
 * hours are read from the order's last change of status.
 */
export const REMIND_AFTER_MS = 48 * 3_600_000
/** Units issued stay in the pipeline this long (« Parts émises, 30 derniers jours »). */
export const ISSUED_WINDOW_DAYS = 30
/** What moved since the last visit, when the caller gives no date. */
export const DEFAULT_SINCE_DAYS = 7
export const ACTIVITY_LIMIT = 20

/** The statuses that close an order: out of the pipeline, but units issued lately. */
export const CLOSED = ['rejected', 'cancelled', 'units_issued', 'commitment_confirmed'] as const
/** The statuses in which the order waits on the client (7.1): a client to remind. */
export const CLIENT_OWNED = ['investor', 'lp_contact', 'lp_preparer', 'lp_signatory']

/**
 * The lines of « Activité récente » (PAR-10: file approved, funds received, units issued, new
 * document), with the steps of an order the adviser follows. Only lines visible to the client,
 * never one only compliance reads.
 */
export const ACTIVITY_ACTIONS: readonly string[] = [
  'subscription.signed',
  'subscription.approved',
  'subscription.funded',
  'subscription.units_issued',
  'subscription.info_requested',
  'subscription.ask_change',
  'subscription.rejected',
  'file.approved',
  'document.added',
  // D2 v133: « … vous montre ses souscriptions faites seule », and its withdrawal.
  'holder.direct_orders_shown',
  'holder.direct_orders_hidden',
]

/** The day in Paris (the house's dates), as YYYY-MM-DD: « today » for every read. */
export const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/** The partner's default scope (PAR-10, PAR-20): a firm head sees the firm, an adviser their own. */
export const defaultScope = (rights: Rights): DashboardScope =>
  rights.firms.some((m) => m.role === 'firm_admin') ? 'firm' : 'mine'

/** The adviser's own clients: those they are the referent of or advise an order of. */
export const mineOf = (rights: Rights): SQL =>
  or(
    eq(t.holder.referentAdviserId, rights.userId),
    sql`EXISTS (SELECT 1 FROM app.subscription s
          WHERE s.holder_id = ${t.holder.id} AND s.adviser_user_id = ${rights.userId})`,
  ) as SQL

export async function getDashboard(
  db: Database,
  rights: Rights,
  input: { scope?: DashboardScope; since?: Date | null; now?: Date } = {},
) {
  if (rights.audience !== 'partner' || rights.firms.length === 0) return notFound()
  // PAR-10: a firm head sees the firm, an adviser their own clients first.
  const scope: DashboardScope = input.scope ?? defaultScope(rights)
  const now = input.now ?? new Date()
  const since = input.since ?? new Date(now.getTime() - DEFAULT_SINCE_DAYS * DAY)

  // The holders of the scope: those the session reads, and for `mine` those the adviser is the
  // referent of or advises an order of.
  const readable = holderScope(rights, 'holder.read')
  const holderRows = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    // The display filter of the guided journeys (PRD 50, 6.2): another visitor's clients and
    // orders are hidden, here as in their lists.
    .where(
      and(
        scope === 'firm' ? readable : and(readable, mineOf(rights)),
        visible([t.holder.visitorId]),
      ),
    )
  const holderIds = holderRows.map((h) => h.id)
  const names = await holderNames(db, holderIds)
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? null) : null)

  // Subscriptions of those holders, each checked: a draft is read by its initiator only.
  const subRows =
    holderIds.length === 0
      ? []
      : await db
          .select({ sub: t.subscription, fundName: t.fund.name, fundShortName: t.fund.shortName })
          .from(t.subscription)
          .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
          .where(
            and(inArray(t.subscription.holderId, holderIds), visible([t.subscription.visitorId])),
          )
          .orderBy(desc(t.subscription.statusChangedAt), desc(t.subscription.id))
  const subs: typeof subRows = []
  for (const row of subRows) {
    const read = await authorize(db, rights, 'subscription.read', {
      kind: 'subscription',
      id: row.sub.id,
    })
    if (read.allowed) subs.push(row)
  }
  const line = (row: (typeof subs)[number]) => ({
    subscriptionId: row.sub.id,
    reference: row.sub.reference,
    status: row.sub.status,
    holderId: row.sub.holderId,
    holderName: nameOf(row.sub.holderId),
    fund: { id: row.sub.fundId, name: row.fundName, shortName: row.fundShortName },
    amount: row.sub.amount,
    currency: row.sub.currency,
    since: row.sub.statusChangedAt,
  })

  // « Ce qui attend de vous »: orders the adviser owns now (a draft is to finish, not awaited),
  // requests of 1vest to the adviser, and clients an order has waited on for 48 hours.
  const waiting: (ReturnType<typeof line> & { kind: string; requestId?: string })[] = []
  for (const row of subs) {
    if ((CLOSED as readonly string[]).includes(row.sub.status) || row.sub.status === 'draft') {
      continue
    }
    // Her own order, shown to the firm, is never its to act on nor to remind (D2 v133).
    if (row.sub.channel === 'direct') continue
    if (await owns(db, rights, row.sub)) {
      waiting.push({ kind: 'subscription_to_act', ...line(row) })
    } else if (
      CLIENT_OWNED.includes(row.sub.ownerRole ?? '') &&
      now.getTime() - row.sub.statusChangedAt.getTime() >= REMIND_AFTER_MS
    ) {
      waiting.push({ kind: 'client_to_remind', ...line(row) })
    }
  }
  const requests = await adviserRequests(db, rights, holderIds, scope)
  const bySub = new Map(subs.map((s) => [s.sub.id, s]))
  const asked = []
  for (const req of requests) {
    const sub = req.subscriptionId ? bySub.get(req.subscriptionId) : undefined
    asked.push({
      kind: 'request_from_onevest',
      requestId: req.id,
      subject: req.subject,
      dueOn: req.dueOn,
      since: req.createdAt,
      subscriptionId: req.subscriptionId,
      investorFileId: req.investorFileId,
      holderId: req.holderId,
      holderName: nameOf(req.holderId),
      fund: sub ? { id: sub.sub.fundId, name: sub.fundName, shortName: sub.fundShortName } : null,
      amount: sub?.sub.amount ?? null,
      currency: sub ? sub.sub.currency : null,
    })
  }

  // A sampling check's request to the firm (D2 v194 10): its head and the household's adviser,
  // in either scope; another adviser never.
  const spot = await firmSpotRequests(db, rights, { open: true, now })
  for (const r of spot.ok ? spot.value : []) {
    asked.push({
      kind: 'spot_check_request',
      requestId: r.id,
      householdId: r.householdId,
      holderId: r.holderId,
      name: r.householdName,
      year: r.year,
      dueOn: r.dueOn,
      late: r.state === 'late',
      since: new Date(r.requestedAt),
    })
  }

  // « 1vest vous propose une cliente » (#253, step 3): a request proposed to the firm, to invite
  // her; to the adviser it names in `mine`. Her name only: the firm reads no fund, amount or
  // file before she accepts.
  const firms = rights.firms.map((m) => m.adviserFirmId)
  const proposed = await db
    .select({
      id: t.adviserIntroduction.id,
      at: t.adviserIntroduction.proposedAt,
      first: t.person.firstNames,
      last: t.person.lastName,
    })
    .from(t.adviserIntroduction)
    .innerJoin(t.holder, eq(t.holder.id, t.adviserIntroduction.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(
      and(
        eq(t.adviserIntroduction.status, 'proposed'),
        inArray(t.adviserIntroduction.adviserFirmId, firms),
        visible([t.adviserIntroduction.visitorId, t.holder.visitorId]),
        scope === 'firm' ? undefined : eq(t.adviserIntroduction.adviserUserId, rights.userId),
      ),
    )
  for (const p of proposed) {
    asked.push({
      kind: 'introduction_proposed',
      introductionId: p.id,
      since: p.at as Date,
      clientName: [p.first, p.last].filter(Boolean).join(' '),
    })
  }

  // « Souscriptions »: count and amount by status, orders in progress and units issued lately.
  const issuedFrom = now.getTime() - ISSUED_WINDOW_DAYS * DAY
  const pipeline = new Map<
    string,
    { status: string; count: number; amount: number; currency: string }
  >()
  for (const { sub } of subs) {
    // Her own orders, shown to the firm, are not its business in progress (D2 v133).
    if (sub.channel === 'direct') continue
    const closed = (CLOSED as readonly string[]).includes(sub.status)
    if (closed && !(sub.status === 'units_issued' && sub.statusChangedAt.getTime() >= issuedFrom)) {
      continue
    }
    const entry = pipeline.get(sub.status) ?? {
      status: sub.status,
      count: 0,
      amount: 0,
      currency: 'EUR',
    }
    // Amounts in euros: every fund of the demo is (the catalogue's classes).
    if (sub.currency !== 'EUR') continue
    entry.count += 1
    entry.amount += sub.amount ?? 0
    pipeline.set(sub.status, entry)
  }

  const updatesDue = await dueFiles(db, rights, holderIds, now)
  const assets = await assetsOf(db, holderIds)
  const activity = await recentActivity(db, rights, holderIds, since, names)

  return ok({
    scope,
    since,
    waiting: [...waiting, ...asked].sort(
      (a, b) => new Date(a.since).getTime() - new Date(b.since).getTime(),
    ),
    pipeline: [...pipeline.values()],
    updatesDue,
    assets,
    activity,
  })
}

/**
 * Open requests of 1vest addressed to an adviser, on a subscription or a file of the scope's
 * holders, each read checked: in `mine`, those to the adviser by name or to no one by name; in
 * `firm`, those to any of the firm's advisers.
 */
export async function adviserRequests(
  db: Database,
  rights: Rights,
  holderIds: string[],
  scope: DashboardScope,
) {
  if (holderIds.length === 0) return []
  const addressee =
    scope === 'firm'
      ? sql`true`
      : or(isNull(t.request.addresseeUserId), eq(t.request.addresseeUserId, rights.userId))
  const rows = await db
    .select({
      request: t.request,
      holderId: sql<
        string | null
      >`COALESCE(${t.subscription.holderId}, ${t.investorFile.holderId})`,
    })
    .from(t.request)
    .leftJoin(t.subscription, eq(t.subscription.id, t.request.subscriptionId))
    .leftJoin(t.investorFile, eq(t.investorFile.id, t.request.investorFileId))
    .where(
      and(
        eq(t.request.status, 'open'),
        eq(t.request.addresseeRole, 'adviser'),
        addressee,
        visible([t.subscription.visitorId]),
        or(
          inArray(t.subscription.holderId, holderIds),
          inArray(t.investorFile.holderId, holderIds),
        ),
      ),
    )
    .orderBy(t.request.createdAt)
  const out = []
  for (const r of rows) {
    if (await readsRequestSubject(db, rights, r.request))
      out.push({ ...r.request, holderId: r.holderId })
  }
  return out
}

/**
 * The current files of these holders, each with what falls due first: its next review or the
 * end of validity of a current block (an identity document, 6.3). Not checked by `authorize`:
 * the caller checks each file it shows.
 */
export async function currentFiles(db: Database, holderIds: string[]) {
  if (holderIds.length === 0) return []
  const files = await db
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      status: t.investorFile.status,
      nextReviewAt: t.investorFile.nextReviewAt,
      approvedAt: t.investorFile.approvedAt,
    })
    .from(t.investorFile)
    .where(and(inArray(t.investorFile.holderId, holderIds), eq(t.investorFile.isCurrent, 'yes')))
  const blocks =
    files.length === 0
      ? []
      : await db
          .select({
            investorFileId: t.fileBlock.investorFileId,
            kind: t.fileBlock.kind,
            validUntil: t.fileBlock.validUntil,
          })
          .from(t.fileBlock)
          .where(
            and(
              inArray(
                t.fileBlock.investorFileId,
                files.map((f) => f.id),
              ),
              isNull(t.fileBlock.supersededAt),
            ),
          )
  return files.map((f) => {
    const dates = [
      ...(f.nextReviewAt ? [{ what: 'review', dueOn: f.nextReviewAt }] : []),
      ...blocks
        .filter((b) => b.investorFileId === f.id && b.validUntil)
        .map((b) => ({ what: b.kind as string, dueOn: b.validUntil as string })),
    ].sort((a, b) => a.dueOn.localeCompare(b.dueOn))
    return { ...f, first: dates[0] as { what: string; dueOn: string } | undefined }
  })
}

/**
 * « Clients à mettre à jour »: per holder, the earliest date its current file falls due, its
 * next review or the end of validity of a current block (an identity document, 6.3), counted by
 * deadline: past, within 30 days, within 31 to 90 days; the buckets do not overlap. A declared
 * change asks its own item by its own day (8.4, rule 3; INV-106). A file whose update is open
 * (`update_due`, `restricted`) or sent and in review is listed whatever its date, until 1vest
 * decides (D2 v173 `PAR-26-suite`, state 2); it is counted by the date its line shows, and one
 * opened more than 90 days ahead (a campaign, BO-45) with the furthest. Each file is checked by
 * `authorize`.
 */
export async function dueFiles(db: Database, rights: Rights, holderIds: string[], now: Date) {
  type Due = {
    holderId: string
    fileId: string
    status: string
    /** What falls due first: `review`, or the kind of the block. */
    what: string
    dueOn: string | null
    bucket: 'overdue' | 'within30Days' | 'within90Days'
  }
  const clients: Due[] = []
  if (holderIds.length === 0) return { overdue: 0, within30Days: 0, within90Days: 0, clients }
  const files = await currentFiles(db, holderIds)
  const today = parisDay(now)
  const in30 = parisDay(new Date(now.getTime() + 30 * DAY))
  const in90 = parisDay(new Date(now.getTime() + 90 * DAY))
  for (const f of files) {
    const first = f.first
    const marked = f.status === 'update_due' || f.status === 'restricted'
    const sent = f.status === 'submitted' || f.status === 'in_review'
    if (!marked && !sent && (!first || first.dueOn > in90)) continue
    if (!(await authorize(db, rights, 'file.read', { kind: 'investor_file', id: f.id })).allowed) {
      continue
    }
    const update = marked || sent ? await updateRead(db, f) : null
    if (!marked && !update && (!first || first.dueOn > in90)) continue
    const change = update?.change ?? null
    const what = change
      ? change.kind === 'country'
        ? 'tax_residence'
        : 'contact'
      : (first?.what ?? 'review')
    const dueOn = change && update?.answerBy ? update.answerBy : (first?.dueOn ?? null)
    // As BO-45's `reviewBucket`: a file sent by the client and in 1vest's hands is never late,
    // its date passed or none; a line beyond 90 days (a campaign's) counts with the furthest tab.
    const bucket =
      dueOn === null || dueOn < today
        ? sent
          ? 'within30Days'
          : 'overdue'
        : dueOn <= in30
          ? 'within30Days'
          : 'within90Days'
    clients.push({ holderId: f.holderId, fileId: f.id, status: f.status, what, dueOn, bucket })
  }
  clients.sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? ''))
  return {
    overdue: clients.filter((c) => c.bucket === 'overdue').length,
    within30Days: clients.filter((c) => c.bucket === 'within30Days').length,
    within90Days: clients.filter((c) => c.bucket === 'within90Days').length,
    clients,
  }
}

/** The positions of these holders with units, and the latest published NAV of their class. */
export async function heldPositions(
  db: Database,
  holderIds: string[],
  forFirm = false,
  /** Also the firm's direct part of each position (the dashboard's assets only). */
  withDirect = false,
) {
  // A firm reads none of the units her direct orders bought while she does not show them (#253).
  const units: SQL<number> = forFirm
    ? firmUnits
    : sql<number>`${t.position.unitsScaled}`.mapWith(Number)
  return holderIds.length === 0
    ? []
    : await db
        .select({
          holderId: t.position.holderId,
          unitsScaled: units,
          /** Of those, the units her direct orders bought, shown to the firm (D2 v133). */
          directScaled: forFirm && withDirect ? firmDirectUnits : sql<number>`0`.mapWith(Number),
          shareClassId: t.shareClass.id,
          unitDecimals: t.shareClass.unitDecimals,
          currency: t.shareClass.currency,
          fundId: t.fund.id,
          fundName: t.fund.name,
          fundShortName: t.fund.shortName,
          nav: sql<string | null>`(SELECT n.value::text FROM app.nav n
              WHERE n.share_class_id = ${t.shareClass.id} ORDER BY n.date DESC LIMIT 1)`,
          navDate: sql<string | null>`(SELECT n.date::text FROM app.nav n
              WHERE n.share_class_id = ${t.shareClass.id} ORDER BY n.date DESC LIMIT 1)`,
          /** Every unit of the position, the firm's or not: what `distributedSince` was paid on. */
          heldScaled: sql<number>`${t.position.unitsScaled}`.mapWith(Number),
          /**
           * The distributions paid on the position after its class's last NAV, up to today: the
           * NAV still holds them (foundations 4.4, the value rolled forward, as `listPositions`).
           */
          distributedSince: sql<number>`(SELECT coalesce(sum(o.amount), 0) FROM app.operation o
              WHERE o.holder_id = ${t.position.holderId}
                AND o.share_class_id = ${t.position.shareClassId}
                AND o.type = 'distribution'
                AND o.value_date <= (now() AT TIME ZONE 'Europe/Paris')::date
                AND o.value_date > coalesce((SELECT max(n.date) FROM app.nav n
                  WHERE n.share_class_id = ${t.position.shareClassId}), '-infinity'::date))`.mapWith(
            Number,
          ),
          /** The capital calls paid on it after that NAV that issued no unit: the NAV misses them. */
          calledSince: sql<number>`(SELECT coalesce(sum(o.amount), 0) FROM app.operation o
              WHERE o.holder_id = ${t.position.holderId}
                AND o.share_class_id = ${t.position.shareClassId}
                AND o.type = 'capital_call' AND o.units_scaled = 0
                AND o.value_date <= (now() AT TIME ZONE 'Europe/Paris')::date
                AND o.value_date > coalesce((SELECT max(n.date) FROM app.nav n
                  WHERE n.share_class_id = ${t.position.shareClassId}), '-infinity'::date))`.mapWith(
            Number,
          ),
        })
        .from(t.position)
        .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
        .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
        .where(and(inArray(t.position.holderId, holderIds), gte(units, 1)))
}

/**
 * The value of `units` of a held position (`heldPositions`) at its class's last NAV, rolled
 * forward as `listPositions` rolls it (foundations 4.4): less the distributions paid on the
 * position since that NAV, plus the unit-less calls paid since, each in the share of those
 * units. Never below zero.
 */
export function rolledValue(
  r: {
    unitDecimals: number
    nav: string
    heldScaled: number
    distributedSince: number
    calledSince: number
  },
  units: number,
): number {
  const since = r.calledSince - r.distributedSince
  const share = r.heldScaled > 0 && since !== 0 ? Math.round((since * units) / r.heldScaled) : 0
  return Math.max(valueAt(units, r.unitDecimals, r.nav) + share, 0)
}

/**
 * « Encours chez 1vest »: the value of the scope's positions at the latest published NAV of
 * each class, rolled forward as the client's sheet rolls it (`rolledValue`), in total and by fund, with the dates of the NAVs used. Euros only.
 */
async function assetsOf(db: Database, holderIds: string[]) {
  // The dashboard is a firm's (`getDashboard`).
  const rows = await heldPositions(db, holderIds, true, true)
  const byFund = new Map<
    string,
    {
      id: string
      name: string
      shortName: string | null
      value: number
      /** « dont … souscrits en direct » (D2 v133): of `value`, her own orders she shows. */
      direct: number
      currency: string
    }
  >()
  const clients = new Set<string>()
  const showing = new Set<string>()
  const dates: string[] = []
  let total = 0
  let direct = 0
  for (const r of rows) {
    if (r.currency !== 'EUR' || !r.nav || !r.navDate) continue
    const value = rolledValue({ ...r, nav: r.nav }, r.unitsScaled)
    const own = r.directScaled > 0 ? rolledValue({ ...r, nav: r.nav }, r.directScaled) : 0
    total += value
    direct += own
    clients.add(r.holderId)
    if (own > 0) showing.add(r.holderId)
    dates.push(r.navDate)
    const fund = byFund.get(r.fundId) ?? {
      id: r.fundId,
      name: r.fundName,
      shortName: r.fundShortName,
      value: 0,
      direct: 0,
      currency: 'EUR',
    }
    fund.value += value
    fund.direct += own
    byFund.set(r.fundId, fund)
  }
  dates.sort()
  return {
    currency: 'EUR',
    total,
    /**
     * Of `total`, what clients subscribed alone and show the firm (D2 v133 « dont … souscrits
     * en direct, montrés par N clientes »): it earns the firm nothing (foundations 1.35).
     */
    direct,
    /** The clients whose shown direct orders hold units now. */
    directClients: showing.size,
    /**
     * The clients holding units (D2 v210 PAR-10, its InfoTip): the persons who hold some, or whose
     * household does through a company; a company is no client of its own, as on PAR-20 and BO-51.
     */
    clients: await clientsHolding(db, holderIds, clients),
    funds: byFund.size,
    navFrom: dates[0] ?? null,
    navTo: dates.at(-1) ?? null,
    byFund: [...byFund.values()].sort((a, b) => b.value - a.value),
  }
}

/**
 * The firm's clients among `holderIds` who hold units (`holding`), or whose household does: a
 * client is a person; a company adds none (D2 v210, D3 v231 `BO-51-clients`).
 */
export async function clientsHolding(db: Database, holderIds: string[], holding: Set<string>) {
  if (holderIds.length === 0 || holding.size === 0) return 0
  const holders = await db
    .select({ id: t.holder.id, type: t.holder.type, householdId: t.holder.householdId })
    .from(t.holder)
    .where(inArray(t.holder.id, holderIds))
  const households = new Set(
    holders.filter((h) => holding.has(h.id) && h.householdId).map((h) => h.householdId),
  )
  return holders.filter(
    (h) =>
      h.type === 'person' &&
      (holding.has(h.id) || (h.householdId !== null && households.has(h.householdId))),
  ).length
}

/** Whether a line's subject is an order placed alone (`channel` direct), or one of its documents. */
async function ofDirectOrder(db: Database, subjectType: string, subjectId: string) {
  if (subjectType !== 'subscription' && subjectType !== 'document') return false
  const id =
    subjectType === 'subscription'
      ? subjectId
      : (
          await db
            .select({ id: t.document.subscriptionId })
            .from(t.document)
            .where(eq(t.document.id, subjectId))
        )[0]?.id
  if (!id) return false
  const [sub] = await db
    .select({ channel: t.subscription.channel })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  return sub?.channel === 'direct'
}

/**
 * « Activité récente »: the lines of `ACTIVITY_ACTIONS` on the scope's holders since `since`,
 * and the fund documents published since then of the funds they hold, newest first. A line is
 * shown when the session reads its subject; a document when `authorize` lets it read it.
 */
async function recentActivity(
  db: Database,
  rights: Rights,
  holderIds: string[],
  since: Date,
  names: Map<string, string>,
) {
  if (holderIds.length === 0) return []
  const actions = ACTIVITY_ACTIONS.filter((a) => !COMPLIANCE_ONLY_LINES.includes(a))
  const lines = await db
    .select({
      id: t.timelineEvent.id,
      action: t.timelineEvent.action,
      subjectType: t.timelineEvent.subjectType,
      subjectId: t.timelineEvent.subjectId,
      holderId: t.timelineEvent.holderId,
      occurredAt: t.timelineEvent.occurredAt,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        inArray(t.timelineEvent.holderId, holderIds),
        inArray(t.timelineEvent.action, actions),
        eq(t.timelineEvent.visibleToClient, 'yes'),
        gte(t.timelineEvent.occurredAt, since),
        visibleEvent(t.timelineEvent.id),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
  const items: {
    kind: 'line' | 'fund_document'
    id: string
    action: string
    subjectType: string
    subjectId: string
    holderId: string | null
    holderName: string | null
    fundId: string | null
    title: string | null
    occurredAt: Date
    /**
     * « Souscrite en direct » (D2 v133): a line of her switch, or of an order she placed alone
     * and shows the firm (its own lines, and those of its documents).
     */
    direct: boolean
  }[] = []
  const joined = new Map<string, Date | null>()
  for (const { after, ...l } of lines) {
    if (items.length >= ACTIVITY_LIMIT) break
    // Her switch, from the day she joined the firm, and not as it went off then (#253).
    if (SWITCH_ACTIONS.includes(l.action) && l.holderId) {
      if (!joined.has(l.holderId)) joined.set(l.holderId, await joinedFirmAt(db, l.holderId))
      if (!firmReadsSwitchLine({ ...l, after }, joined.get(l.holderId) ?? null)) continue
    }
    const target =
      l.subjectType === 'holder'
        ? ({ kind: 'holder', id: l.subjectId, action: 'holder.read' } as const)
        : l.subjectType === 'subscription'
          ? ({ kind: 'subscription', id: l.subjectId, action: 'subscription.read' } as const)
          : l.subjectType === 'investor_file'
            ? ({ kind: 'investor_file', id: l.subjectId, action: 'file.read' } as const)
            : l.subjectType === 'document'
              ? ({ kind: 'document', id: l.subjectId, action: 'document.read' } as const)
              : null
    if (!target) continue
    const read = await authorize(db, rights, target.action, { kind: target.kind, id: target.id })
    if (!read.allowed) continue
    items.push({
      kind: 'line',
      ...l,
      direct: l.subjectType === 'holder' || (await ofDirectOrder(db, l.subjectType, l.subjectId)),
      holderName: l.holderId ? (names.get(l.holderId) ?? null) : null,
      fundId: null,
      title: null,
    })
  }
  const docs = await db
    .select({
      id: t.document.id,
      fundId: t.document.fundId,
      title: t.document.title,
      category: t.document.category,
      publishedAt: t.document.publishedAt,
      classId: t.shareClass.id,
      subscriberKinds: t.shareClass.subscriberKinds,
      professionalOnly: t.shareClass.professionalOnly,
      holdingRoutes: t.shareClass.holdingRoutes,
      inKindOnly: t.shareClass.inKindOnly,
    })
    .from(t.document)
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.document.shareClassId))
    .where(
      and(
        eq(t.document.class, 'generic'),
        isNull(t.document.deletedAt),
        gte(t.document.publishedAt, since),
        sql`${t.document.fundId} IN (SELECT c.fund_id FROM app.position p
          JOIN app.share_class c ON c.id = p.share_class_id
          WHERE ${firmUnitsOfP} > 0 AND p.holder_id IN (${sql.join(
            holderIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )}))`,
      ),
    )
    .orderBy(desc(t.document.publishedAt))
  // Each kind is checked before it is cut: the newest ACTIVITY_LIMIT the session reads. A
  // class's own document goes with its class, as in the fund (`getFund`): one of a class the
  // session does not see is not told.
  const sees = await eligibleFor(db, rights)
  let documents = 0
  for (const d of docs) {
    if (documents >= ACTIVITY_LIMIT) break
    if (!d.publishedAt) continue
    if (
      d.classId &&
      d.subscriberKinds &&
      !(
        sees &&
        seesClass(sees, {
          id: d.classId,
          subscriberKinds: d.subscriberKinds,
          professionalOnly: d.professionalOnly ?? false,
          holdingRoutes: d.holdingRoutes ?? [],
          inKindOnly: d.inKindOnly ?? false,
        })
      )
    ) {
      continue
    }
    if (!(await authorize(db, rights, 'document.read', { kind: 'document', id: d.id })).allowed) {
      continue
    }
    items.push({
      kind: 'fund_document',
      id: d.id,
      action: 'document.published',
      subjectType: 'document',
      subjectId: d.id,
      holderId: null,
      holderName: null,
      fundId: d.fundId,
      title: d.title,
      occurredAt: d.publishedAt,
      direct: false,
    })
    documents += 1
  }
  return items
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, ACTIVITY_LIMIT)
}

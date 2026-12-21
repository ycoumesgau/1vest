import { randomUUID } from 'node:crypto'
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { seenNow, visible, visibleHolder } from '../demo/visitors'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import {
  atomically,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import {
  amountOf,
  capCents,
  capRatioBp,
  cutOffAt,
  lastBusinessDay,
  navDateAfter,
  paymentBy,
  periodOf,
  quarterOf,
  type Rounding,
  servedInPart,
  servedUnits,
  unitsForAmount,
} from './compute'
import { type Preparer, requestLabels } from './labels'
import { issueNotice } from './notice'
import { availableUnits, type RedemptionRequest, tellOutcome } from './service'

/**
 * BO-83 (foundations 6.6): a fund's requests of a month centralised on the last business day of
 * the next month, at 5 pm Paris time, served in full or, under the cap the manager activates
 * with a reason, each in the same share; then executed at the NAV that follows. A run is not
 * undone in the application.
 */

export type RedemptionRun = typeof t.redemptionRun.$inferSelect

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))

/** The middle office's right on the house (#560). */
async function runner(db: Database | Tx, rights: Rights): Promise<Refusal | null> {
  const decision = await authorize(db as Database, rights, 'redemption.run', { kind: 'house' })
  return decision.allowed ? null : notFound()
}

/** A line of a run: a request received in the period, what it asks and is served. */
export type RunLine = {
  request: RedemptionRequest
  unitDecimals: number
  /** How its class turns an amount into units (« arrondi au millième inférieur », 10.1.2). */
  rounding: Rounding
  /** At the last NAV published: units × NAV, or the amount asked. */
  estimated: number
  /** Units served: all of them, or the share under the cap, rounded down to the fraction. */
  servedScaled: number
  /**
   * Step 3's « Montant »: once centralised, the units served at the NAV it is executed at (by
   * amount, the share of the amount turned into units the fund's way); once executed, what was
   * paid. Null while that NAV is missing, and before the centralisation.
   */
  amount: number | null
  /** « Hortense Maréchal », and « Julien Abadie, Hélianthe Patrimoine » or « Sans conseiller ». */
  holderName: string
  preparedBy: Preparer | null
  /** Her units of the class now, and those left once this line and those before it are served. */
  heldScaled: number
  remainingScaled: number
  /** « État après l'exécution »: as it would end, or as it ended once executed. */
  outcome: 'executed' | 'partly_executed' | 'not_executed'
}

/** What BO-83's step 2 shows before « Centraliser les demandes ». */
export type RunPreview = {
  fundId: string
  centralisationDate: string
  period: { from: string; to: string }
  /** « Disponible le 30/11/2026 à 17 h ». */
  opensAt: Date
  /**
   * Every line is a guided journey's request (PRD 50; the owner, 8 December 2026): the run may be
   * centralised before `opensAt`, and is then executed at a value entered for the demonstration
   * (« Valeur liquidative de démonstration », D3 v206). Any other request keeps the fund's
   * calendar.
   */
  journeysOnly: boolean
  /** Centralised before its date, for guided journeys only. */
  early: boolean
  run: RedemptionRun | null
  lines: RunLine[]
  unitsAsked: number
  estimated: number
  nav: { date: string; value: string } | null
  netAssets: { amount: number; asOf: string } | null
  /** The fund's cap, in basis points of the net assets per calendar quarter; null: none. */
  capBp: number | null
  /** The cap of the quarter in cents, before what it already executed; null without net assets. */
  capAmount: number | null
  executedThisQuarter: number
  /** The share every request is served under the cap, were it activated now. */
  ratioBp: number
  /** « Activé par Sarah B. »: who set the cap, by name. */
  capSetByName: string | null
  /**
   * Step 3, once centralised: the NAV it is executed at (« Valeur liquidative du 04/12/2026 »),
   * whether a class still lacks it (« Manquante », blocking), and « Paiement au plus tard le ».
   */
  execution: {
    navDate: string | null
    navMissing: boolean
    paymentBy: string | null
    /** That NAV once entered (its first class's): « 160,00 € ». */
    navValue: string | null
    /**
     * A guided journey's run (`early`): executed at « Valeur liquidative de démonstration », a
     * value entered with « Exécuter les rachats » (prefilled with `published`), kept on the run
     * (`navValue` once executed), never among the fund's NAVs (D3 v206).
     */
    demo: boolean
    /**
     * For a demo run: the class's last published NAV on or before the execution day, never one
     * entered in BO-62 (D3 v206: « n'est pas reprise »), proposed as the demo value; else null.
     */
    published: { date: string; value: string } | null
    /**
     * Who entered that NAV in BO-62, and when (D3 v161 18: « Saisie par vous le 07/12/2026 »);
     * null for a published one. Entered for the demonstration, it is « Exemple de démonstration ».
     */
    entered: { by: string; byName: string | null; at: Date } | null
  } | null
  /** « Exécutés le 07/12/2026 à 10:05, par vous »: who executed the run, by name. */
  executedByName: string | null
  /**
   * Step 3 to come: « Une fois la valeur liquidative du 04/12/2026 saisie », the valuation day
   * after the centralisation, from the last NAV of its first line's class; null without one.
   */
  executesAt: string | null
}

async function fundOf(tx: Database | Tx, fundId: string) {
  const [fund] = await tx
    .select({ id: t.fund.id, capBp: t.fund.redemptionCapBp, frequency: t.fund.redemptionFrequency })
    .from(t.fund)
    .where(eq(t.fund.id, fundId))
  return fund ?? null
}

/** The requests a centralisation takes, with their class's fraction and last NAV. */
async function linesOf(
  tx: Database | Tx,
  fundId: string,
  date: string,
  status: RedemptionRequest['status'],
  runId?: string,
) {
  const rows = await tx
    .select({
      request: t.redemptionRequest,
      unitDecimals: t.shareClass.unitDecimals,
      rounding: t.shareClass.redemptionRounding,
    })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        runId
          ? eq(t.redemptionRequest.runId, runId)
          : and(
              eq(t.redemptionRequest.cutOffDate, date),
              eq(t.redemptionRequest.status, status),
              // A batch acts on what its screen lists (owner, 7 December 2026, point 6).
              visible([t.redemptionRequest.visitorId]),
              visibleHolder(t.redemptionRequest.holderId),
            ),
      ),
    )
    .orderBy(t.redemptionRequest.confirmedAt, t.redemptionRequest.id)
  const navs = new Map<string, { date: string; value: string } | null>()
  for (const r of rows) {
    if (navs.has(r.request.shareClassId)) continue
    const [nav] = await tx
      .select({ date: t.nav.date, value: t.nav.value })
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, r.request.shareClassId), lte(t.nav.date, date)))
      .orderBy(desc(t.nav.date))
      .limit(1)
    navs.set(r.request.shareClassId, nav ?? null)
  }
  return { rows, navs }
}

const estimateOf = (
  r: RedemptionRequest,
  unitDecimals: number,
  nav: { value: string } | null | undefined,
) =>
  r.kind === 'amount'
    ? (r.amount ?? 0)
    : nav
      ? amountOf(r.unitsScaled ?? 0, unitDecimals, nav.value)
      : 0

/** What the run of `date` would do now, with the cap as set (or as it would be). */
async function preview(
  tx: Database | Tx,
  fundId: string,
  date: string,
): Promise<Outcome<RunPreview>> {
  const fund = await fundOf(tx, fundId)
  if (!fund) return notFound()
  if (!isDay(date) || lastBusinessDay(date) !== date)
    return invalid({ centralisationDate: 'invalid' })
  let chosen = await runOf(tx, fundId, date)
  let found = await linesOf(
    tx,
    fundId,
    date,
    'requested',
    chosen && chosen.status !== 'preparing' ? chosen.id : undefined,
  )
  if ((!chosen || chosen.status === 'preparing') && found.rows.length === 0) {
    // Nothing waits: the last J5 run of the day, if any.
    const journey = await journeyRunOf(tx, fundId, date)
    if (journey) {
      chosen = journey
      found = await linesOf(tx, fundId, date, 'requested', journey.id)
    }
  }
  const run = chosen
  const taken = run && run.status !== 'preparing'
  const { rows, navs } = found
  const [net] = await tx
    .select({ amount: t.fundNetAssets.amount, asOf: t.fundNetAssets.asOf })
    .from(t.fundNetAssets)
    .where(and(eq(t.fundNetAssets.fundId, fundId), lte(t.fundNetAssets.asOf, date)))
    .orderBy(desc(t.fundNetAssets.asOf))
    .limit(1)
  const quarter = quarterOf(date)
  const [done] = await tx
    .select({
      paid: sql<number>`coalesce(sum(${t.redemptionRequest.paidAmount}), 0)`.mapWith(Number),
    })
    .from(t.redemptionRequest)
    .innerJoin(t.redemptionRun, eq(t.redemptionRun.id, t.redemptionRequest.runId))
    .where(
      and(
        eq(t.redemptionRun.fundId, fundId),
        // A J5 run's amounts are at a value entered for the demonstration: not the fund's.
        eq(t.redemptionRun.journey, false),
        gte(t.redemptionRun.centralisationDate, quarter.from),
        lte(t.redemptionRun.centralisationDate, quarter.to),
        // The quarter as this visitor's screens show it paid (PRD 50, 6.2): the requests they see,
        // whichever visitor's run served them.
        visible([t.redemptionRequest.visitorId]),
        visibleHolder(t.redemptionRequest.holderId),
      ),
    )
  const executedThisQuarter = done?.paid ?? 0
  const estimated = rows.reduce(
    (sum, r) => sum + estimateOf(r.request, r.unitDecimals, navs.get(r.request.shareClassId)),
    0,
  )
  const capAmount = fund.capBp && net ? capCents(net.amount, fund.capBp) : null
  const ratioBp =
    capAmount === null ? 10_000 : capRatioBp(capAmount - executedThisQuarter, estimated)
  // Under the cap as set: the share decided at the centralisation, or the one it would take now.
  const applied = taken ? (run.capRatioBp ?? 10_000) : run?.capRatioBp != null ? ratioBp : 10_000
  const labels = await requestLabels(
    tx as Database,
    rows.map((r) => r.request),
  )
  const positions = await heldOf(tx, rows)
  const executed = run?.status === 'executed'
  const navs3 = taken ? await executionNavs(tx, run) : null
  // What stays of each holding once the lines before are served, in the order they are executed.
  const left = new Map(positions)
  // Centralised, its NAV entered: each line as `executeRun` will serve it, never more than its
  // origin holds (#262, #562) nor the holding left by the lines before; by amount, its units at
  // that NAV the fund's way.
  const origins = new Map<string, number>()
  const atExecution = async (r: (typeof rows)[number], nav: string, ratio: number) => {
    const key = `${r.request.holderId}:${r.request.shareClassId}`
    const origin = r.request.adviserFirmId ? 'firm' : 'direct'
    const byOrigin = `${key}:${origin}`
    if (!origins.has(byOrigin)) {
      const { ofOrigin } = await availableUnits(
        tx,
        r.request.holderId,
        r.request.shareClassId,
        origin,
        r.request.id,
      )
      origins.set(byOrigin, ofOrigin)
    }
    const share = Number((BigInt(r.request.amount ?? 0) * BigInt(ratio)) / 10_000n)
    const wanted =
      r.request.kind === 'amount'
        ? unitsForAmount(
            share,
            r.unitDecimals,
            nav,
            (r.rounding ?? 'down') as Rounding,
            Number.MAX_SAFE_INTEGER,
          )
        : (r.request.servedScaled ?? 0)
    const units = Math.min(wanted, origins.get(byOrigin) ?? 0, left.get(key) ?? 0)
    origins.set(byOrigin, (origins.get(byOrigin) ?? 0) - units)
    const paid = units > 0 ? amountOf(units, r.unitDecimals, nav) : 0
    const partly = servedInPart(
      {
        kind: r.request.kind as 'units' | 'amount',
        amount: r.request.amount,
        unitsScaled: r.request.unitsScaled,
      },
      units,
      ratio,
      r.unitDecimals,
      nav,
    )
    return { units, paid, partly }
  }
  const lines: RunLine[] = []
  for (const r of rows) {
    const key = `${r.request.holderId}:${r.request.shareClassId}`
    const ratio = taken ? (run.capRatioBp ?? 10_000) : applied
    const atNav = !executed ? navs3?.byClass.get(r.request.shareClassId) : undefined
    const before = left.get(key) ?? 0
    const served = atNav ? await atExecution(r, atNav.value, ratio) : null
    // By amount and centralised before its NAV: its units are known at the execution only.
    const pending = !served && taken && !executed && r.request.kind === 'amount'
    const servedScaled = served
      ? served.units
      : taken
        ? (r.request.servedScaled ?? 0)
        : servedUnits(r.request.unitsScaled ?? 0, applied)
    const remaining = executed ? before : Math.max(before - servedScaled, 0)
    if (!executed) left.set(key, remaining)
    const outcome: RunLine['outcome'] = executed
      ? (r.request.status as RunLine['outcome'])
      : served
        ? served.units === 0 || served.paid === 0
          ? 'not_executed'
          : served.partly
            ? 'partly_executed'
            : 'executed'
        : pending
          ? ratio < 10_000
            ? 'partly_executed'
            : 'executed'
          : servedScaled === 0
            ? 'not_executed'
            : ratio < 10_000 || servedScaled < (r.request.unitsScaled ?? 0)
              ? 'partly_executed'
              : 'executed'
    lines.push({
      request: r.request,
      unitDecimals: r.unitDecimals,
      rounding: (r.rounding ?? 'down') as Rounding,
      estimated: estimateOf(r.request, r.unitDecimals, navs.get(r.request.shareClassId)),
      servedScaled,
      amount: executed ? (r.request.paidAmount ?? 0) : served ? served.paid : null,
      ...labels(r.request),
      heldScaled: positions.get(key) ?? 0,
      remainingScaled: remaining,
      outcome,
    })
  }
  const [setter] = run?.capSetBy
    ? await tx
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, run.capSetBy))
    : []
  const firstExecutionNav = navs3
    ? ([...navs3.byClass.values()][0] as
        | { value: string; enteredBy: string | null; createdAt: Date }
        | undefined)
    : undefined
  const nameOf = async (userId: string | null | undefined) => {
    if (!userId) return null
    const [user] = await tx
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, userId))
    return user?.name ?? null
  }
  const execution = navs3
    ? {
        navDate: navs3.navDate,
        navMissing: !navs3.navDate || navs3.missing.length > 0,
        paymentBy: navs3.navDate ? paymentBy(navs3.navDate) : null,
        navValue: navs3.demo ? (run?.demoNav ?? null) : (firstExecutionNav?.value ?? null),
        demo: navs3.demo,
        published:
          navs3.demo && navs3.navDate && rows[0]
            ? await lastPublished(tx, rows[0].request.shareClassId, navs3.navDate)
            : null,
        entered: firstExecutionNav?.enteredBy
          ? {
              by: firstExecutionNav.enteredBy,
              byName: await nameOf(firstExecutionNav.enteredBy),
              at: firstExecutionNav.createdAt,
            }
          : null,
      }
    : null
  const executedByName = await nameOf(run?.executedBy)
  const firstNav = rows[0] ? navs.get(rows[0].request.shareClassId) : null
  return ok({
    fundId,
    centralisationDate: date,
    period: periodOf(date),
    opensAt: cutOffAt(date),
    journeysOnly: await journeysOnly(tx, rows),
    early: Boolean(run?.journey),
    run: run ?? null,
    lines,
    unitsAsked: rows.reduce((sum, r) => sum + (r.request.unitsScaled ?? 0), 0),
    estimated,
    nav: firstNav ?? null,
    netAssets: net ?? null,
    capBp: fund.capBp,
    capAmount,
    executedThisQuarter,
    ratioBp,
    capSetByName: setter?.name ?? null,
    executedByName,
    execution,
    executesAt: execution?.navDate ?? (firstNav ? navDateAfter(date, firstNav.date) : null),
  })
}

/**
 * Which of these holders are the client of a J5 « Demander un rachat » run (`journey_run.holder_id`):
 * the only requests centralised before the fund's date (the owner, 8 December 2026).
 */
export async function journeyRedemptions(tx: Database | Tx, holderIds: string[]) {
  const ids = [...new Set(holderIds)]
  if (ids.length === 0) return new Set<string>()
  const found = await tx
    .selectDistinct({ holderId: t.journeyRun.holderId })
    .from(t.journeyRun)
    .where(and(inArray(t.journeyRun.holderId, ids), eq(t.journeyRun.journey, 'J5')))
  return new Set(found.map((f) => f.holderId as string))
}

/** Whether every line is the request of a J5 run's client (`journeyRedemptions`). */
async function journeysOnly(
  tx: Database | Tx,
  rows: { request: Pick<RedemptionRequest, 'holderId'> }[],
) {
  if (rows.length === 0) return false
  const found = await journeyRedemptions(
    tx,
    rows.map((r) => r.request.holderId),
  )
  return rows.every((r) => found.has(r.request.holderId))
}

/** The day `days` before a day (`YYYY-MM-DD`). */
const dayBefore = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)

/** The units each holding of the lines holds now, by `holderId:shareClassId`. */
async function heldOf(
  tx: Database | Tx,
  rows: { request: Pick<RedemptionRequest, 'holderId' | 'shareClassId'> }[],
) {
  const holders = [...new Set(rows.map((r) => r.request.holderId))]
  const classes = [...new Set(rows.map((r) => r.request.shareClassId))]
  const found =
    holders.length === 0
      ? []
      : await tx
          .select({
            holderId: t.position.holderId,
            shareClassId: t.position.shareClassId,
            units: t.position.unitsScaled,
          })
          .from(t.position)
          .where(
            and(inArray(t.position.holderId, holders), inArray(t.position.shareClassId, classes)),
          )
  return new Map(found.map((p) => [`${p.holderId}:${p.shareClassId}`, p.units]))
}

/** GET BO-83's step 2: the centralisation of `date` for a fund, as it stands. */
export async function previewRun(
  db: Database,
  rights: Rights,
  fundId: string,
  date: string,
): Promise<Outcome<RunPreview>> {
  const refused = await runner(db, rights)
  if (refused) return refused
  if (!isId(fundId)) return notFound()
  return preview(db, fundId, date)
}

/**
 * The run of a fund and day this request plays (PRD 50, 6.2, point 6): a visitor's own, or the
 * one of a visitor they share a journey run with; without a mark (a script, the seed), the run of
 * no visitor. Each visitor's batch takes what their screen lists, so it is a run of its own.
 */
async function runOf(tx: Database | Tx, fundId: string, date: string, lock = false) {
  const { visitors } = seenNow()
  const query = tx
    .select()
    .from(t.redemptionRun)
    .where(
      and(
        eq(t.redemptionRun.fundId, fundId),
        eq(t.redemptionRun.centralisationDate, date),
        eq(t.redemptionRun.journey, false),
        visitors.length > 0
          ? inArray(t.redemptionRun.visitorId, [...visitors])
          : isNull(t.redemptionRun.visitorId),
      ),
    )
    // The visitor's own first, then a companion's.
    .orderBy(
      sql`${t.redemptionRun.visitorId} IS NOT DISTINCT FROM ${visitors[0] ?? null}::uuid DESC`,
    )
    .limit(1)
  const [run] = lock ? await query.for('update') : await query
  return run
}

/**
 * The last J5 run of a fund and day this visitor sees (`journey`), shown once nothing waits: a
 * second J5 played on the same day of the calendar makes a run of its own.
 */
async function journeyRunOf(tx: Database | Tx, fundId: string, date: string) {
  const { visitors } = seenNow()
  const [run] = await tx
    .select()
    .from(t.redemptionRun)
    .where(
      and(
        eq(t.redemptionRun.fundId, fundId),
        eq(t.redemptionRun.centralisationDate, date),
        eq(t.redemptionRun.journey, true),
        visitors.length > 0
          ? inArray(t.redemptionRun.visitorId, [...visitors])
          : isNull(t.redemptionRun.visitorId),
      ),
    )
    .orderBy(desc(t.redemptionRun.centralisedAt), desc(t.redemptionRun.id))
    .limit(1)
  return run
}

/** The run of a fund and day, made when first needed, locked for the change. */
async function lockRun(tx: Tx, fundId: string, date: string, now: Date) {
  if (!(await runOf(tx, fundId, date))) {
    // Its mark is the request's (the column's default).
    await tx
      .insert(t.redemptionRun)
      .values({ fundId, centralisationDate: date, createdAt: now, updatedAt: now })
      .onConflictDoNothing()
  }
  return (await runOf(tx, fundId, date, true)) as RedemptionRun
}

/**
 * « Activer le plafond » with its « Motif »: every request of the run served at the share the
 * room of the quarter leaves (D3 `BO-83-plafond`: 74,15 %); removable until it is centralised.
 */
export async function setRunCap(
  db: Database,
  w: Writer,
  input: { fundId?: unknown; centralisationDate?: unknown; reason?: unknown },
): Promise<Outcome<RedemptionRun>> {
  const refused = await runner(db, w.rights)
  if (refused) return refused
  if (!isId(input.fundId)) return notFound()
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (reason.length === 0) return invalid({ reason: 'required' })
  if (reason.length > 500) return invalid({ reason: 'too_long' })
  const fundId = input.fundId
  const date = input.centralisationDate
  return atomically(db, async (tx) => {
    const seen = await preview(tx, fundId, date as string)
    if (!seen.ok) return seen
    if (seen.value.capAmount === null) return invalid({ cap: 'unavailable' })
    const run = await lockRun(tx, fundId, date as string, w.now)
    if (run.status !== 'preparing') return wrongStatus(run.status)
    const [after] = await tx
      .update(t.redemptionRun)
      .set({
        capRatioBp: seen.value.ratioBp,
        capReason: reason,
        capSetBy: w.rights.userId,
        capSetAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.redemptionRun.id, run.id))
      .returning()
    await record(tx, w, {
      subjectType: 'redemption_run',
      subjectId: run.id,
      action: 'redemption_run.cap_set',
      after: { ratioBp: seen.value.ratioBp },
      reason,
      staffOnly: true,
    })
    return ok(after as RedemptionRun)
  })
}

/** « Retirer le plafond », before the centralisation only. */
export async function removeRunCap(
  db: Database,
  w: Writer,
  input: { fundId?: unknown; centralisationDate?: unknown },
): Promise<Outcome<RedemptionRun>> {
  const refused = await runner(db, w.rights)
  if (refused) return refused
  if (!isId(input.fundId) || !isDay(input.centralisationDate)) return notFound()
  const fundId = input.fundId
  const date = input.centralisationDate
  return atomically(db, async (tx) => {
    if (!(await runOf(tx, fundId, date))) return notFound()
    const run = await lockRun(tx, fundId, date, w.now)
    if (run.status !== 'preparing') return wrongStatus(run.status)
    if (run.capRatioBp === null) return wrongStatus('no_cap')
    const [after] = await tx
      .update(t.redemptionRun)
      .set({ capRatioBp: null, capReason: null, capSetBy: null, capSetAt: null, updatedAt: w.now })
      .where(eq(t.redemptionRun.id, run.id))
      .returning()
    await record(tx, w, {
      subjectType: 'redemption_run',
      subjectId: run.id,
      action: 'redemption_run.cap_removed',
      before: { ratioBp: run.capRatioBp },
      staffOnly: true,
    })
    return ok(after as RedemptionRun)
  })
}

/**
 * « Centraliser les demandes »: from 5 pm on the day, the requests received in the period pass
 * to « Centralisée » with the units each is served; they can no longer be withdrawn. Nothing is
 * paid yet. Under the cap, the share is taken again from the requests as they stand at 5 pm.
 */
export async function centraliseRun(
  db: Database,
  w: Writer,
  input: { fundId?: unknown; centralisationDate?: unknown },
): Promise<Outcome<RedemptionRun>> {
  const refused = await runner(db, w.rights)
  if (refused) return refused
  if (!isId(input.fundId)) return notFound()
  const fundId = input.fundId
  const date = input.centralisationDate as string
  return atomically(db, async (tx) => {
    // No request changes while it is taken: theirs are locked as each one's holding is.
    await tx.execute(sql`LOCK TABLE ${t.redemptionRequest} IN SHARE ROW EXCLUSIVE MODE`)
    const seen = await preview(tx, fundId, date)
    if (!seen.ok) return seen
    // Before its date: a guided journey's requests only, the demonstration's (PRD 50).
    const early = w.now < seen.value.opensAt
    if (early && !seen.value.journeysOnly) {
      return invalid({ centralisationDate: 'not_yet' })
    }
    let run: RedemptionRun
    let after: RedemptionRun | undefined
    let ratio: number | null
    if (early) {
      // A J5 run of its own, centralised at once, with no cap (D3 v206, state 2).
      if (seen.value.run?.journey) return invalid({ requests: 'none' })
      if (seen.value.lines.length === 0) return invalid({ requests: 'none' })
      ratio = null
      ;[after] = await tx
        .insert(t.redemptionRun)
        .values({
          fundId,
          centralisationDate: date,
          journey: true,
          status: 'centralised',
          centralisedBy: w.rights.userId,
          centralisedAt: w.now,
          createdAt: w.now,
          updatedAt: w.now,
        })
        .returning()
      run = after as RedemptionRun
    } else {
      run = await lockRun(tx, fundId, date, w.now)
      if (run.status !== 'preparing') return wrongStatus(run.status)
      if (seen.value.lines.length === 0) return invalid({ requests: 'none' })
      ratio = run.capRatioBp === null ? null : seen.value.ratioBp
      ;[after] = await tx
        .update(t.redemptionRun)
        .set({
          status: 'centralised',
          capRatioBp: ratio,
          centralisedBy: w.rights.userId,
          centralisedAt: w.now,
          updatedAt: w.now,
        })
        .where(eq(t.redemptionRun.id, run.id))
        .returning()
    }
    for (const line of seen.value.lines) {
      const served = servedUnits(line.request.unitsScaled ?? 0, ratio ?? 10_000)
      const [row] = await tx
        .update(t.redemptionRequest)
        .set({ status: 'centralised', runId: run.id, servedScaled: served, updatedAt: w.now })
        .where(eq(t.redemptionRequest.id, line.request.id))
        .returning()
      const r = row as RedemptionRequest
      await record(tx, w, {
        subjectType: 'redemption_request',
        subjectId: r.id,
        holderId: r.holderId,
        action: 'redemption.centralised',
        before: { status: 'requested' },
        after: { status: 'centralised', servedScaled: served, ratioBp: ratio },
      })
      await tellOutcome(tx, w, r)
    }
    await record(tx, w, {
      subjectType: 'redemption_run',
      subjectId: run.id,
      action: 'redemption_run.centralised',
      after: {
        requests: seen.value.lines.length,
        unitsAsked: seen.value.unitsAsked,
        ratioBp: ratio,
        // Before its date, for guided journeys' requests (PRD 50).
        early,
      },
      reason: run.capReason,
      staffOnly: true,
    })
    return ok(after as RedemptionRun)
  })
}

/** A NAV entered for the demonstration (`redemption_run.demo_nav`): above zero, under a million euros. */
const DEMO_NAV = /^(0|[1-9][0-9]{0,5})(\.[0-9]{1,6})?$/

/** A class's last published NAV on or before `day`: one BO-62 entered (`entered_by`) is not. */
async function lastPublished(tx: Database | Tx, shareClassId: string, day: string) {
  const [nav] = await tx
    .select({ date: t.nav.date, value: t.nav.value })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, shareClassId), lte(t.nav.date, day), isNull(t.nav.enteredBy)))
    .orderBy(desc(t.nav.date))
    .limit(1)
  return nav ?? null
}

/**
 * The NAV a centralised run is executed at, per class: the first valuation day after it. A guided
 * journey's run centralised early (`journey`; D3 v206 `BO-83-parcours-etats`) has none of the
 * fund's: it is executed on the day it was centralised at the value entered for the
 * demonstration, `demo` (BO-62 is never read nor written for it).
 */
export async function executionNavs(tx: Database | Tx, run: RedemptionRun) {
  const classes = await tx
    .selectDistinct({ id: t.redemptionRequest.shareClassId })
    .from(t.redemptionRequest)
    .where(eq(t.redemptionRequest.runId, run.id))
  type Row = {
    id: string
    shareClassId: string
    value: string
    enteredBy: string | null
    createdAt: Date
  }
  if (classes.length === 0)
    return { navDate: null, byClass: new Map<string, Row>(), missing: [] as string[], demo: false }
  if (run.journey) {
    return {
      navDate: run.navDate ?? parisDay(run.centralisedAt as Date),
      byClass: new Map<string, Row>(),
      missing: [] as string[],
      demo: true,
    }
  }
  const [last] = await tx
    .select({ date: t.nav.date })
    .from(t.nav)
    .where(
      and(
        inArray(
          t.nav.shareClassId,
          classes.map((c) => c.id),
        ),
        lte(t.nav.date, run.centralisationDate),
      ),
    )
    .orderBy(desc(t.nav.date))
    .limit(1)
  const navDate = last ? navDateAfter(run.centralisationDate, last.date) : null
  const navs: Row[] =
    navDate && classes.length > 0
      ? await tx
          .select({
            id: t.nav.id,
            shareClassId: t.nav.shareClassId,
            value: t.nav.value,
            enteredBy: t.nav.enteredBy,
            createdAt: t.nav.createdAt,
          })
          .from(t.nav)
          .where(
            and(
              eq(t.nav.date, navDate),
              inArray(
                t.nav.shareClassId,
                classes.map((c) => c.id),
              ),
            ),
          )
      : []
  return {
    navDate,
    byClass: new Map(navs.map((n) => [n.shareClassId, n])),
    missing: classes.map((c) => c.id).filter((id) => !navs.some((n) => n.shareClassId === id)),
    demo: false,
  }
}

/**
 * « Exécuter les rachats », once the NAV that follows the centralisation is entered: each request
 * served writes its ledger line, lowers the position, and expects its payment to the holder,
 * within a month of the NAV; it passes to « Exécuté », « Exécuté en partie » or « Non exécuté »,
 * and its holder and firm are told without an amount (N19). One executed, in full or in part,
 * gets its notice in her documents (`issueNotice`, #841): the store is needed to execute. Should
 * the execution not commit, the notices already written are removed from the store.
 */
export async function executeRun(
  db: Database,
  w: Writer,
  storage: Storage,
  runId: string,
  input: { demoNav?: unknown } = {},
): Promise<Outcome<RedemptionRun>> {
  const refused = await runner(db, w.rights)
  if (refused) return refused
  if (!isId(runId)) return notFound()
  if (
    input.demoNav != null &&
    (typeof input.demoNav !== 'string' ||
      !DEMO_NAV.test(input.demoNav) ||
      Number(input.demoNav) <= 0)
  )
    return invalid({ demoNav: 'invalid' })
  const demoNav = typeof input.demoNav === 'string' ? input.demoNav : null
  const written: string[] = []
  const notices: Storage = {
    ...storage,
    // Recorded before the write: one that times out here may still have stored the object.
    async write(key, bytes, mimeType, replace) {
      written.push(key)
      await storage.write(key, bytes, mimeType, replace)
    },
  }
  // A notice written for an execution that does not commit holds her data with no row: removed.
  const discard = () => Promise.allSettled(written.map((key) => storage.remove(key)))
  try {
    const outcome = await executeIn(db, w, notices, runId, demoNav)
    if (!outcome.ok) await discard()
    return outcome
  } catch (e) {
    await discard()
    throw e
  }
}

function executeIn(
  db: Database,
  w: Writer,
  storage: Storage,
  runId: string,
  demoNav: string | null,
): Promise<Outcome<RedemptionRun>> {
  return atomically(db, async (tx) => {
    const [run] = await tx
      .select()
      .from(t.redemptionRun)
      .where(eq(t.redemptionRun.id, runId))
      .for('update')
    if (!run) return notFound()
    if (run.status !== 'centralised') return wrongStatus(run.status)
    const { navDate, byClass, missing, demo } = await executionNavs(tx, run)
    // A guided journey's run is executed at the value entered for it, and only such a run is.
    if (demo && !demoNav) return invalid({ demoNav: 'required' })
    if (!demo && demoNav) return invalid({ demoNav: 'not_allowed' })
    if (!navDate || missing.length > 0) return invalid({ nav: 'missing' })
    await tx.execute(sql`LOCK TABLE ${t.position} IN SHARE ROW EXCLUSIVE MODE`)
    const rows = await tx
      .select({
        request: t.redemptionRequest,
        unitDecimals: t.shareClass.unitDecimals,
        rounding: t.shareClass.redemptionRounding,
      })
      .from(t.redemptionRequest)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
      .where(eq(t.redemptionRequest.runId, run.id))
      .orderBy(t.redemptionRequest.confirmedAt, t.redemptionRequest.id)
    const ratio = run.capRatioBp ?? 10_000
    for (const { request: r, unitDecimals, rounding } of rows) {
      const nav: { id: string | null; value: string } = demoNav
        ? { id: null, value: demoNav }
        : (byClass.get(r.shareClassId) as { id: string; value: string })
      const [position] = await tx
        .select()
        .from(t.position)
        .where(
          and(eq(t.position.holderId, r.holderId), eq(t.position.shareClassId, r.shareClassId)),
        )
      const held = position?.unitsScaled ?? 0
      // Never more than its origin holds now (#262, #562): the firm's units for one it prepared,
      // her direct units for one she asked; the lines before it in this run already left.
      const { ofOrigin } = await availableUnits(
        tx,
        r.holderId,
        r.shareClassId,
        r.adviserFirmId ? 'firm' : 'direct',
        r.id,
      )
      // By amount: the share of the amount served, turned into units at this NAV the fund's
      // way (6.6); a class whose rounding BO-61 removed since rounds down, never paying above
      // the amount asked. In units: the units served.
      const share = Number((BigInt(r.amount ?? 0) * BigInt(ratio)) / 10_000n)
      const wanted =
        r.kind === 'amount'
          ? unitsForAmount(
              share,
              unitDecimals,
              nav.value,
              (rounding ?? 'down') as Rounding,
              Number.MAX_SAFE_INTEGER,
            )
          : (r.servedScaled ?? 0)
      const units = Math.min(wanted, ofOrigin, held)
      const paid = units > 0 ? amountOf(units, unitDecimals, nav.value) : 0
      if (units === 0 || paid === 0) {
        const [row] = await tx
          .update(t.redemptionRequest)
          .set({ status: 'not_executed', servedScaled: 0, executedAt: w.now, updatedAt: w.now })
          .where(eq(t.redemptionRequest.id, r.id))
          .returning()
        await record(tx, w, {
          subjectType: 'redemption_request',
          subjectId: r.id,
          holderId: r.holderId,
          action: 'redemption.not_executed',
          before: { status: r.status },
          after: { status: 'not_executed' },
        })
        await tellOutcome(tx, w, row as RedemptionRequest)
        continue
      }
      // Served in part: under the cap, or clipped by what its origin holds (`servedInPart`).
      const partly = servedInPart(
        { kind: r.kind as 'units' | 'amount', amount: r.amount, unitsScaled: r.unitsScaled },
        units,
        ratio,
        unitDecimals,
        nav.value,
      )
      const operationId = randomUUID()
      await tx.insert(t.operation).values({
        id: operationId,
        holderId: r.holderId,
        shareClassId: r.shareClassId,
        type: 'redemption',
        unitsScaled: units,
        amount: paid,
        currency: r.currency,
        navValue: nav.value,
        valueDate: navDate,
        createdAt: w.now,
      })
      // The cost leaves with the units, in proportion: what stays is the cost of what stays.
      const costOut = held > 0 ? Math.round(((position?.cost ?? 0) * units) / held) : 0
      await tx
        .update(t.position)
        .set({
          unitsScaled: sql`${t.position.unitsScaled} - ${units}`,
          cost: sql`${t.position.cost} - ${costOut}`,
          updatedAt: w.now,
        })
        .where(
          and(eq(t.position.holderId, r.holderId), eq(t.position.shareClassId, r.shareClassId)),
        )
      await tx.insert(t.payment).values({
        operationId,
        direction: 'outgoing',
        expectedAmount: paid,
        currency: r.currency,
        method: 'transfer',
        // Visibly of the demonstration, one per request.
        reference: `DEMO-RACHAT-${r.reference ?? r.id.slice(0, 8).toUpperCase()}`,
        status: 'expected',
        createdAt: w.now,
        updatedAt: w.now,
      })
      const status = partly ? 'partly_executed' : 'executed'
      const [row] = await tx
        .update(t.redemptionRequest)
        .set({
          status,
          servedScaled: units,
          paidAmount: paid,
          navId: nav.id,
          operationId,
          executedAt: w.now,
          updatedAt: w.now,
        })
        .where(eq(t.redemptionRequest.id, r.id))
        .returning()
      await record(tx, w, {
        subjectType: 'redemption_request',
        subjectId: r.id,
        holderId: r.holderId,
        action: `redemption.${status}`,
        before: { status: r.status },
        after: { status, servedScaled: units, paidAmount: paid, navDate },
      })
      // Its execution notice, once, in her documents (#841): none for one not executed.
      await issueNotice(tx, w, storage, row as RedemptionRequest, run)
      await tellOutcome(tx, w, row as RedemptionRequest)
    }
    const [after] = await tx
      .update(t.redemptionRun)
      .set({
        status: 'executed',
        navDate,
        demoNav,
        executedBy: w.rights.userId,
        executedAt: w.now,
        updatedAt: w.now,
      })
      .where(eq(t.redemptionRun.id, run.id))
      .returning()
    await record(tx, w, {
      subjectType: 'redemption_run',
      subjectId: run.id,
      action: 'redemption_run.executed',
      after: {
        navDate,
        requests: rows.length,
        on: parisDay(w.now),
        ...(demoNav ? { demoNav } : {}),
      },
      staffOnly: true,
    })
    return ok(after as RedemptionRun)
  })
}

import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { notFound, ok } from '../outcome'
import { type Flow, ratio, valueAt, yearlyReturnBp } from './returns'

/**
 * The positions of a holder (INV-20, INV-21, PAR-25; lot 1, #139), for whoever reads the holder:
 * each line with its fund and class, its units, what it was paid and is worth at the latest
 * published NAV, its NAV history and its operations, then the totals and the commitments of an
 * institutional holder. Positions are derived from the ledger (`operation`), as centralisation
 * writes it.
 */

type Operation = typeof t.operation.$inferSelect

/**
 * The entry fee of an order whose units an operation issued: its amount × its rate, read on the
 * subscription, the first of the two sources foundations 4.4 names (the subscription, or its
 * matched payments; issue #74). The canvases show the amount paid in with its fee, and the
 * prototype wins over the specification's interim « without the fee ».
 */
const feeOf = (sub: { amount: number | null; entryFeeBp: number | null } | undefined) =>
  sub?.amount && sub.entryFeeBp ? Math.round((sub.amount * sub.entryFeeBp) / 10_000) : 0

export type Figures = {
  /** Invested, entry fees excluded, as the ledger holds it. */
  invested: number
  entryFees: number
  /** What the holder paid: invested and entry fees. */
  paidIn: number
  distributed: number
  redeemed: number
  value: number
  gain: number
  /** Multiples to two decimals: total (TVPI), distributed (DPI), remaining (RVPI). */
  multiple: number | null
  dpi: number | null
  rvpi: number | null
  /** Net yearly return to date in basis points (XIRR), null under a year (PAR-25). */
  yearlyReturnBp: number | null
}

/** The figures of foundations 4.4 from a position's or a level's amounts (exported for its test). */
export function figures(parts: {
  invested: number
  entryFees: number
  distributed: number
  redeemed: number
  value: number
  flows: Flow[]
  /** The day the twelve months of the yearly return are counted to (foundations 4.4). */
  today: string
}): Figures {
  const paidIn = parts.invested + parts.entryFees
  const back = parts.distributed + parts.redeemed
  return {
    invested: parts.invested,
    entryFees: parts.entryFees,
    paidIn,
    distributed: parts.distributed,
    redeemed: parts.redeemed,
    value: parts.value,
    gain: parts.value + back - paidIn,
    multiple: ratio(parts.value + back, paidIn),
    dpi: ratio(back, paidIn),
    rvpi: ratio(parts.value, paidIn),
    yearlyReturnBp: yearlyReturnBp(parts.flows, parts.today),
  }
}

const sum = (ops: Operation[], type: Operation['type']) =>
  ops.filter((o) => o.type === type).reduce((n, o) => n + o.amount, 0)

export async function listPositions(
  db: Executor,
  rights: Rights,
  holderId: string,
  input: { today?: string } = {},
) {
  const read = await readBook(db, rights, holderId, input)
  return read.ok ? ok(read.value.book) : read
}

/** The most holders one combined book reads: his own and his companies'. */
export const BOOK_HOLDERS = 10

/**
 * « Titulaire : Tout » of Portefeuille (D1 (suite) v64 4 c): the books of several holders the
 * caller reads, his own and his companies', as one. Each position says its holder; the totals
 * are summed from the positions' amounts and the yearly return taken on every flow at once,
 * never averaged. A holder the caller does not read makes the whole read a 404.
 */
export async function listBook(
  db: Executor,
  rights: Rights,
  holderIds: readonly string[],
  input: { today?: string } = {},
) {
  const today = input.today ?? parisDay(new Date())
  const ids = [...new Set(holderIds)]
  if (ids.length === 0 || ids.length > BOOK_HOLDERS) return notFound()
  const reads = []
  for (const id of ids) {
    const read = await readBook(db, rights, id, { today })
    if (!read.ok) return read
    reads.push(read.value)
  }
  const sums = { invested: 0, entryFees: 0, distributed: 0, redeemed: 0, value: 0 }
  for (const r of reads)
    for (const k of Object.keys(sums) as (keyof typeof sums)[]) sums[k] += r.sums[k]
  const positions = reads.flatMap((r) =>
    r.book.positions.map((p) => ({ ...p, holderId: r.book.holderId })),
  )
  const held = positions.filter((p) => p.unitsScaled > 0 && p.currency === 'EUR')
  return ok({
    holderIds: ids,
    positions,
    totals: {
      currency: 'EUR',
      positions: held.length,
      funds: new Set(held.map((p) => p.fund.id)).size,
      ...figures({ ...sums, flows: reads.flatMap((r) => r.flows), today }),
      // The investor's « Tout » (D1 (suite) v64 4 c): a firm's « en direct » share (D2 v133) is
      // told on one client's book only.
      directValue: null,
    },
    commitments: reads.flatMap((r) =>
      r.book.commitments.map((c) => ({ ...c, holderId: r.book.holderId })),
    ),
  })
}

/** One holder's book, with the amounts and flows its totals came from (`listBook`, its tests). */
export async function readBook(
  db: Executor,
  rights: Rights,
  holderId: string,
  input: { today?: string } = {},
) {
  // Paris's day, as the portals date « today ».
  const today = input.today ?? parisDay(new Date())
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const rows = await db
    .select({ position: t.position, shareClass: t.shareClass, fund: t.fund })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.position.holderId, holderId))
    .orderBy(asc(t.fund.name), asc(t.shareClass.code))
  const classIds = rows.map((r) => r.shareClass.id)
  const ops = await db
    .select()
    .from(t.operation)
    .where(eq(t.operation.holderId, holderId))
    // The ledger's order, as `access/firm-units.ts` walks it.
    .orderBy(asc(t.operation.valueDate), asc(t.operation.createdAt), asc(t.operation.id))
  const subIds = [...new Set(ops.flatMap((o) => (o.subscriptionId ? [o.subscriptionId] : [])))]
  const examples = await examplesOf(db, ops)
  // #562: a redemption her adviser prepared takes the firm's units only, never her direct ones.
  const redemptionIds = ops.filter((o) => o.type === 'redemption').map((o) => o.id)
  const byFirm = new Set(
    (redemptionIds.length === 0
      ? []
      : await db
          .select({ operationId: t.redemptionRequest.operationId })
          .from(t.redemptionRequest)
          .where(
            and(
              inArray(t.redemptionRequest.operationId, redemptionIds),
              isNotNull(t.redemptionRequest.adviserFirmId),
            ),
          )
    ).map((r) => r.operationId),
  )
  // Foundations 4.4, « Distributed: distributions and redemptions received »: an executed
  // redemption whose payment has not left yet is not received (D1 v272, D2 v180, #739). Its units
  // are gone; its money counts once BO-80 sent it. A ledger line with no payment (written before
  // redemption runs, or by an import) was paid.
  const unpaid = new Set(
    (redemptionIds.length === 0
      ? []
      : await db
          .select({ operationId: t.payment.operationId })
          .from(t.payment)
          .where(
            and(
              inArray(t.payment.operationId, redemptionIds),
              eq(t.payment.direction, 'outgoing'),
              isNull(t.payment.sentAt),
            ),
          )
    ).map((r) => r.operationId),
  )
  const received = (o: Operation) => o.type !== 'redemption' || !unpaid.has(o.id)
  const fromDirectOf = (o: Operation, direct: number) =>
    byFirm.has(o.id) ? 0 : Math.min(direct, o.unitsScaled)
  const subs = new Map(
    (subIds.length === 0
      ? []
      : await db
          .select({
            id: t.subscription.id,
            amount: t.subscription.amount,
            entryFeeBp: t.subscription.entryFeeBp,
            channel: t.subscription.channel,
          })
          .from(t.subscription)
          .where(inArray(t.subscription.id, subIds))
    ).map((s) => [s.id, s]),
  )
  const navs =
    classIds.length === 0
      ? []
      : await db
          .select({ shareClassId: t.nav.shareClassId, value: t.nav.value, date: t.nav.date })
          .from(t.nav)
          .where(inArray(t.nav.shareClassId, classIds))
          .orderBy(asc(t.nav.date))

  // #253 and foundations open point 24 (a, b), accepted on 30 November 2026: a firm reads none
  // of her direct orders while she does not show them to it, nor the units they bought, nor
  // what those units earned. In a class she also bought through the firm, a redemption she asked
  // takes her direct units first, one her adviser prepared the firm's only (#562), and a distribution is the firm's in the share of the units it
  // reads on its date. A class whose every line is hers alone is left out.
  const hiding = rights.audience === 'partner' && !(await directOrdersShown(db, holderId))
  const isDirect = (o: Operation) =>
    o.type === 'subscription' &&
    (o.subscriptionId ? subs.get(o.subscriptionId)?.channel : undefined) === 'direct'
  // D2 v133 and point 24 b (units keep their origin): while she shows them, the firm reads, of a
  // position, the units her direct orders bought and their value, apart from the firm's.
  const splitting = rights.audience === 'partner' && !hiding
  const directOf = (lines: Operation[]) => {
    let direct = 0
    for (const o of lines) {
      if (o.type === 'subscription' && isDirect(o)) direct += o.unitsScaled
      else if (o.type === 'redemption') direct -= fromDirectOf(o, direct)
    }
    return direct
  }
  const firmView = (classId: string) => {
    const lines = ops.filter((o) => o.shareClassId === classId)
    if (!hiding) return { lines, direct: 0 }
    let direct = 0
    let held = 0
    const shown: Operation[] = []
    for (const o of lines) {
      if (o.type === 'subscription') {
        held += o.unitsScaled
        if (isDirect(o)) direct += o.unitsScaled
        else shown.push(o)
      } else if (o.type === 'redemption') {
        const fromDirect = fromDirectOf(o, direct)
        direct -= fromDirect
        held -= o.unitsScaled
        const units = o.unitsScaled - fromDirect
        if (units > 0) {
          shown.push({
            ...o,
            unitsScaled: units,
            amount: Math.round((o.amount * units) / o.unitsScaled),
          })
        }
      } else if (o.type === 'distribution') {
        const amount = held > 0 ? Math.round((o.amount * (held - direct)) / held) : o.amount
        if (amount > 0) shown.push({ ...o, amount })
      } else {
        // A paid call's units are held as a subscription's, never her direct ones (#636).
        if (o.type === 'transfer' || o.type === 'capital_call') held += o.unitsScaled
        shown.push(o)
      }
    }
    return { lines: shown, direct }
  }
  const allFlows: Flow[] = []
  const totals = { invested: 0, entryFees: 0, distributed: 0, redeemed: 0, value: 0 }
  let directValue = 0
  const positions = rows.flatMap(({ position: held, shareClass, fund }) => {
    const { lines: own, direct } = firmView(shareClass.id)
    const position = { ...held, unitsScaled: Math.max(held.unitsScaled - direct, 0) }
    if (hiding && own.length === 0 && position.unitsScaled === 0) return []
    const history = navs
      .filter((n) => n.shareClassId === shareClass.id)
      .map((n) => ({ date: n.date, value: n.value }))
    const nav = history.at(-1) ?? null
    // Foundations 4.4, « Up to today, the value rolled forward from the last NAV »: the figures
    // take every flow up to today, as the operations list them. The units held now are valued at
    // the last NAV; a distribution paid after that NAV's date is still in it, so it is taken off
    // the value (the NAV « adjusted » for the flows since, as fund reports roll it forward),
    // never counted twice. A redemption took its units out of the units held; a call paid after
    // the NAV's date that issued no unit is added at its amount.
    const counted = own.filter((o) => o.valueDate <= today)
    const since = nav ? counted.filter((o) => o.valueDate > nav.date) : []
    // The units held today: a flow dated after today has not moved them yet.
    const unitsToday =
      position.unitsScaled -
      own
        .filter((o) => o.valueDate > today)
        .reduce(
          (n, o) =>
            n +
            (o.type === 'subscription' || o.type === 'capital_call' || o.type === 'transfer'
              ? o.unitsScaled
              : o.type === 'redemption'
                ? -o.unitsScaled
                : 0),
          0,
        )
    const distributedSince = sum(since, 'distribution')
    const calledSince = since
      .filter((o) => o.type === 'capital_call' && o.unitsScaled === 0)
      .reduce((n, o) => n + o.amount, 0)
    const atNav = nav ? valueAt(Math.max(unitsToday, 0), shareClass.unitDecimals, nav.value) : 0
    const value = nav ? Math.max(atNav - distributedSince + calledSince, 0) : 0
    // The day the value is at: the NAV's, or the last flow's after it.
    const valueOn = nav
      ? ([nav.date, ...since.map((o) => o.valueDate)].sort().at(-1) ?? nav.date)
      : null
    // Never more than the position holds, as `firmDirectUnits` caps it.
    const directNow = splitting ? Math.min(directOf(own), position.unitsScaled) : 0
    // As the position: its units now, valued at the last NAV.
    const directPart =
      directNow > 0
        ? {
            unitsScaled: directNow,
            // Rolled forward as the position's value is, in the share of its units.
            value:
              nav && atNav > 0
                ? Math.round(
                    (valueAt(directNow, shareClass.unitDecimals, nav.value) * value) / atNav,
                  )
                : 0,
          }
        : null
    const feeOfOp = (o: Operation) =>
      o.type === 'subscription'
        ? feeOf(o.subscriptionId ? subs.get(o.subscriptionId) : undefined)
        : 0
    const entryFees = counted.reduce((n, o) => n + feeOfOp(o), 0)
    // Money paid in goes out (a subscription with its fee, a capital call); a distribution and a
    // redemption come back. A transfer moves units, not the holder's money: not a flow.
    const flows: Flow[] = counted.flatMap((o) =>
      o.type === 'subscription' || o.type === 'capital_call'
        ? [{ on: o.valueDate, amount: -(o.amount + feeOfOp(o)) }]
        : (o.type === 'distribution' || o.type === 'redemption') && received(o)
          ? [{ on: o.valueDate, amount: o.amount }]
          : [],
    )
    if (valueOn && value > 0) flows.push({ on: valueOn, amount: value })
    const parts = {
      invested: sum(counted, 'subscription') + sum(counted, 'capital_call'),
      entryFees,
      distributed: sum(counted, 'distribution'),
      redeemed: sum(counted.filter(received), 'redemption'),
      value,
    }
    // Totals in the holder's currency: every fund of the demo is in euros.
    if (shareClass.currency === 'EUR') {
      for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += parts[k]
      allFlows.push(...flows)
      directValue += directPart?.value ?? 0
    }
    return {
      id: position.id,
      fund: {
        id: fund.id,
        code: fund.code,
        name: fund.name,
        shortName: fund.shortName,
        status: fund.status,
        fundType: fund.fundType,
        /** INV-20's breakdown by strategy. */
        strategy: fund.strategy,
        /** The fund's asset class (issue 238). */
        assetClass: fund.assetClass,
      },
      shareClass: {
        id: shareClass.id,
        code: shareClass.code,
        isin: shareClass.isin,
        currency: shareClass.currency,
        unitDecimals: shareClass.unitDecimals,
      },
      unitsScaled: position.unitsScaled,
      /**
       * For a firm, of `unitsScaled`, the units her own direct orders bought while she shows
       * them, and their value at `nav` (« Souscrite en direct », D2 v133): they earn the firm
       * nothing (foundations 1.35). Null otherwise.
       */
      direct: directPart,
      currency: shareClass.currency,
      nav,
      /** The date of the NAV that values the units (foundations 4.4). */
      figuresAt: nav?.date ?? null,
      /**
       * Distributions paid after that NAV's date, taken off the units' value at it: the NAV
       * rolled forward (4.4). 0 when none.
       */
      distributedSinceNav: nav ? distributedSince : 0,
      /** The day the value is at, and the yearly return closes on: the NAV's, or a later flow's. */
      valueOn,
      firstInvestedOn: own.find((o) => o.type === 'subscription')?.valueDate ?? null,
      ...figures({ ...parts, flows, today }),
      navHistory: history,
      operations: own.map((o) => ({
        id: o.id,
        type: o.type,
        unitsScaled: o.unitsScaled,
        amount: o.amount,
        currency: o.currency,
        navValue: o.navValue,
        valueDate: o.valueDate,
        subscriptionId: o.subscriptionId,
        /** An executed redemption whose payment has not left: not in « Distribué » yet (4.4). */
        unpaid: !received(o),
        /** « Exemple de démonstration » (rule 9): the seed's, a J5 run's typed NAV, J8's event. */
        example: examples.has(o.id),
      })),
    }
  })
  const commitments = await db
    .select({
      id: t.commitment.id,
      fundId: t.commitment.fundId,
      fundName: t.fund.name,
      committedAmount: t.commitment.committedAmount,
      calledAmount: t.commitment.calledAmount,
      currency: t.commitment.currency,
      subscriptionId: t.commitment.subscriptionId,
    })
    .from(t.commitment)
    .innerJoin(t.fund, eq(t.fund.id, t.commitment.fundId))
    .where(eq(t.commitment.holderId, holderId))
    .orderBy(asc(t.fund.name))
  const held = positions.filter((p) => p.unitsScaled > 0 && p.currency === 'EUR')
  const book = {
    holderId,
    positions,
    totals: {
      currency: 'EUR',
      // Counted as the amounts are: the positions in euros.
      positions: held.length,
      funds: new Set(held.map((p) => p.fund.id)).size,
      ...figures({ ...totals, flows: allFlows, today }),
      /** « Valeur totale chez 1vest, dont … souscrits en direct » (D2 v133): a firm's only. */
      directValue: rights.audience === 'partner' ? directValue : null,
    },
    commitments,
  }
  // The amounts and flows the totals came from, for a book of several holders (`listBook`).
  return ok({ book, sums: totals, flows: allFlows })
}

/** Whether the holder shows her direct orders to her firm (#253). */
/** The seed's ids are version 5 UUIDs; a row the app makes has a random (version 4) one. */
const seeded = (id: string) => id.charAt(14) === '5'

/**
 * The operations shown « Exemple de démonstration » (AGENTS rule 9): the seed's; a guided
 * journey's redemption executed at a NAV entered for the demonstration (J5, D3 v206); a
 * distribution or call paid for an event announced as an example (J8).
 */
async function examplesOf(
  db: Executor,
  ops: readonly { id: string; type: string }[],
): Promise<Set<string>> {
  const redeemed = ops.filter((o) => o.type === 'redemption').map((o) => o.id)
  const paidOut = ops
    .filter((o) => o.type === 'distribution' || o.type === 'capital_call')
    .map((o) => o.id)
  const demoNav =
    redeemed.length === 0
      ? []
      : await db
          .select({ id: t.redemptionRequest.operationId })
          .from(t.redemptionRequest)
          .innerJoin(t.redemptionRun, eq(t.redemptionRun.id, t.redemptionRequest.runId))
          .where(
            and(
              inArray(t.redemptionRequest.operationId, redeemed),
              isNotNull(t.redemptionRun.demoNav),
            ),
          )
  const event =
    paidOut.length === 0
      ? []
      : await db
          .select({ id: t.eventEntitlement.operationId })
          .from(t.eventEntitlement)
          .innerJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
          .where(
            and(inArray(t.eventEntitlement.operationId, paidOut), eq(t.fundEvent.example, true)),
          )
  return new Set([
    ...ops.filter((o) => seeded(o.id)).map((o) => o.id),
    ...[...demoNav, ...event].flatMap((r) => (r.id ? [r.id] : [])),
  ])
}

async function directOrdersShown(db: Executor, holderId: string): Promise<boolean> {
  const [row] = await db
    .select({ shown: t.holder.directOrdersShown })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return row?.shown ?? false
}

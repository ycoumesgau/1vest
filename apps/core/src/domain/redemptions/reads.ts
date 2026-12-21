import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  min,
  ne,
  sql,
} from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { notFound, type Outcome, ok } from '../outcome'
import { accountIn } from '../payments/mandate'
import { SIMULATED_NAV_SOURCE } from '../seed/institutional'
import { maskAddress } from '../signing/service'
import {
  amountOf,
  centralisationFor,
  cutOffAt,
  lastBusinessDay,
  navDateAfter,
  paymentBy,
  periodOf,
  unitsForAmount,
} from './compute'
import { executedNav } from './executed-nav'
import { requestLabels } from './labels'
import { journeyRedemptions, previewRun } from './run'
import {
  availableUnits,
  cancellable,
  classTerms,
  type Origin,
  type RedemptionRequest,
} from './service'

/**
 * The reads of a redemption (INV-26, PAR-21, BO-83): a request with what its screens show beside
 * it, and the terms a new one is asked on. Every figure is computed here, the screens format it.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** The account a redemption is paid to: the one of her current file (« Compte crédité »). */
async function payeeAccount(db: Database, rights: Rights, holderId: string) {
  const [block] = await db
    .select({ data: t.fileBlock.data, fileId: t.investorFile.id })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const account = accountIn(block?.data as Record<string, unknown> | undefined)
  if (!account || !block) return null
  const iban = account.iban.replace(/\s+/g, '')
  // « Compte crédité »: whole to whoever reads her file but the firm (she, the middle office); its
  // end only to the firm, as the frames draw (« se terminant par 017 »), and to everyone else (a
  // viewer of the holder, sales).
  const whole =
    rights.audience !== 'partner' &&
    (await authorize(db, rights, 'file.read', { kind: 'investor_file', id: block.fileId })).allowed
  return { iban: whole ? iban : null, ibanEnd: iban.slice(-3) }
}

/** Its dates as the screens give them: the last day to ask, the centralisation, its 5 pm. */
function datesOf(r: Pick<RedemptionRequest, 'cutOffDate'>, today: string) {
  // Not received yet (a draft, one to confirm): the centralisation a confirmation today joins.
  const centralisation = r.cutOffDate ?? centralisationFor(today).centralisation
  return {
    lastDay: periodOf(centralisation).to,
    centralisation,
    cutOffAt: cutOffAt(centralisation),
  }
}

/**
 * The units a side reads of her position (#253, open point 24 a): all of them for her and the
 * back office; for her firm, without her direct units while she does not show them.
 */
const seenBy = (rights: Rights, units: { held: number; firmHeld: number }) =>
  rights.audience === 'partner' ? units.firmHeld : units.held

/**
 * Why a request was served in part or not at all: the run's cap, or the units it found; and,
 * once centralised, whether its run's cap serves it in part (D2 v166 7 b's note).
 */
async function outcomeOf(db: Database, rights: Rights, r: RedemptionRequest) {
  if (!['partly_executed', 'not_executed', 'centralised'].includes(r.status)) {
    return { outcome: null, capped: false }
  }
  const [run] = r.runId
    ? await db
        .select({ ratioBp: t.redemptionRun.capRatioBp, reason: t.redemptionRun.capReason })
        .from(t.redemptionRun)
        .where(eq(t.redemptionRun.id, r.runId))
    : []
  const capped = run?.ratioBp != null && run.ratioBp < 10_000
  if (r.status === 'centralised') return { outcome: null, capped }
  return {
    outcome: {
      // « Plafond de rachat du fonds atteint », or fewer units of her origin than asked.
      reason: capped ? ('cap' as const) : ('units_held' as const),
      capRatioBp: capped ? (run?.ratioBp ?? null) : null,
      // The « Motif » the middle office wrote is its own.
      capReason: capped && rights.audience === 'backoffice' ? (run?.reason ?? null) : null,
    },
    capped,
  }
}

/**
 * GET …/redemption-requests/{id} (INV-26, PAR-21's states, BO-83's line): to her own sessions and
 * the back office, a draft excepted; to a firm, only one it prepared, while she is its client.
 */
export async function getRedemptionRequest(
  db: Database,
  rights: Rights,
  id: string,
  input: { now?: Date } = {},
): Promise<Outcome<RedemptionDetail>> {
  if (!isId(id)) return notFound()
  const [r] = await db.select().from(t.redemptionRequest).where(eq(t.redemptionRequest.id, id))
  if (!r) return notFound()
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: r.holderId })
  if (!decision.allowed) return notFound()
  if (rights.audience === 'partner') {
    const firms = rights.firms.map((f) => f.adviserFirmId)
    if (!r.adviserFirmId || !firms.includes(r.adviserFirmId)) return notFound()
    // A draft it withdrew is gone from its client's record (D2 v166 8).
    if (r.status === 'cancelled' && r.reference === null) return notFound()
  } else if (r.reference === null) return notFound() // A draft, sent or withdrawn: the firm's own.
  return ok(await detail(db, rights, r, input.now ?? new Date()))
}

/** How a request was confirmed, from its line's `confirmedWith` (`signedWith`); null unsaid. */
function confirmedWith(
  after: Record<string, unknown> | null | undefined,
): { method: 'email_code' | 'face_id'; platform?: 'ios' | 'android' } | null {
  const w = after?.confirmedWith as Record<string, unknown> | undefined
  if (w?.method === 'email_code') return { method: 'email_code' }
  if (w?.method !== 'face_id') return null
  return w.platform === 'ios' || w.platform === 'android'
    ? { method: 'face_id', platform: w.platform }
    : { method: 'face_id' }
}

async function detail(db: Database, rights: Rights, r: RedemptionRequest, now: Date) {
  const today = parisDay(now)
  const [labels, terms, units, account, served] = await Promise.all([
    requestLabels(db, [r]),
    classTerms(db, r.shareClassId, today),
    // Its origin's units (#262, #562): the firm's for one it prepared, her direct ones otherwise.
    availableUnits(db, r.holderId, r.shareClassId, r.adviserFirmId ? 'firm' : 'direct', r.id),
    payeeAccount(db, rights, r.holderId),
    outcomeOf(db, rights, r),
  ])
  const held = seenBy(rights, units)
  const [names] = await db
    .select({
      fundName: t.fund.name,
      shortName: t.fund.shortName,
      code: t.shareClass.code,
      isin: t.shareClass.isin,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.shareClass.id, r.shareClassId))
  const decimals = terms?.unitDecimals ?? 0
  const nav = terms?.nav ?? null
  const done = ['executed', 'partly_executed', 'not_executed'].includes(r.status)
  // Before its execution, an estimate at the last NAV: the units asked or those an amount buys
  // back the fund's way (D2 `PAR-21-rachat`: 8 000,00 € → 50,470 parts).
  const estimate =
    done || !nav || !terms
      ? null
      : r.kind === 'amount'
        ? {
            unitsScaled: unitsForAmount(
              r.amount ?? 0,
              decimals,
              nav.value,
              // A class whose rounding BO-61 removed since: never above the amount asked.
              terms.rounding ?? 'down',
              units.available,
            ),
            amount: r.amount ?? 0,
          }
        : {
            unitsScaled: r.unitsScaled ?? 0,
            amount: amountOf(r.unitsScaled ?? 0, decimals, nav.value),
          }
  const executed = (await executedNav(db, r)) ?? undefined
  // « Sur FR76 … le 20/01/2027 » (D1 v250): its payment once BO-80 sent it.
  const [payment] = r.operationId
    ? await db
        .select({ sentAt: t.payment.sentAt })
        .from(t.payment)
        .where(and(eq(t.payment.operationId, r.operationId), eq(t.payment.direction, 'outgoing')))
    : []
  // « Exemple de démonstration » beside the last value (D1 v255 `RachatTermineeEtats`, its right
  // column): one entered in BO-62 for the demonstration, or a simulated fund's (rule 9), not a
  // published one.
  const [lastEntered] = nav
    ? await db
        .select({ enteredBy: t.nav.enteredBy, source: t.nav.source })
        .from(t.nav)
        .where(eq(t.nav.id, nav.id))
    : []
  // « …, avec Face ID. » or « …, avec un code reçu par e-mail. » (D1 v256 #641): how she confirmed
  // it, as her request or her confirmation recorded it; the phone's kind with Face ID. Hers and
  // 1vest's: the firm that prepared it reads none of it.
  const [confirmation] =
    r.confirmedAt && rights.audience !== 'partner'
      ? await db
          .select({ after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'redemption_request'),
              eq(t.timelineEvent.subjectId, r.id),
              inArray(t.timelineEvent.action, ['redemption.requested', 'redemption.confirmed']),
            ),
          )
          .orderBy(desc(t.timelineEvent.seq))
          .limit(1)
      : []
  // « Confirmée par Camille Vasseur », « Annulée par Camille Vasseur » (D2 v182
  // `PAR-21-rachat-fin`, #765): who confirmed it, from its line, and who cancelled it.
  const [confirmer] = r.confirmedAt
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.timelineEvent)
        .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'redemption_request'),
            eq(t.timelineEvent.subjectId, r.id),
            inArray(t.timelineEvent.action, ['redemption.requested', 'redemption.confirmed']),
          ),
        )
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
    : []
  const [canceller] = r.cancelledBy
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, r.cancelledBy))
    : []
  // Its execution notice (#841), filed once at the run's execution, named to whoever the
  // document's rule (`authorize`) lets read it: the holder's side, the back office, and the
  // firm that prepared it while she is its client and while its balance holds no direct units
  // she hides from it (#253). Not asked of `authorize` here: a staff member's read of a
  // document is traced, and naming it is not reading it.
  const [filed] = ['executed', 'partly_executed'].includes(r.status)
    ? await db
        .select({
          id: t.document.id,
          issuedAt: t.document.publishedAt,
          hidden: t.document.holdsHiddenUnits,
          holderFirmId: t.holder.adviserFirmId,
          shown: t.holder.directOrdersShown,
        })
        .from(t.document)
        .innerJoin(t.holder, eq(t.holder.id, t.document.holderId))
        .where(and(eq(t.document.redemptionRequestId, r.id), isNull(t.document.deletedAt)))
    : []
  const notice =
    filed &&
    (rights.audience !== 'partner' ||
      (r.adviserFirmId !== null &&
        r.adviserFirmId === filed.holderFirmId &&
        (!filed.hidden || filed.shown)))
      ? filed
      : undefined
  const side = rights.audience === 'partner' ? 'firm' : 'holder'
  const dates = datesOf(r, today)
  // « Le code part à c•••••@exemple.fr » (D1 v250): the caller's own address, where
  // `requestRedemptionCode` sends it, while the request waits for her.
  const [caller] =
    r.status === 'awaiting_confirmation' && rights.audience === 'investor'
      ? await db
          .select({ email: t.appUser.email })
          .from(t.appUser)
          .where(eq(t.appUser.id, rights.userId))
      : []
  const execution =
    r.status === 'centralised' && nav
      ? // « En attente de la valeur de la part »: the NAV that follows the centralisation.
        {
          navDate: navDateAfter(dates.centralisation, nav.date),
          navValue: null,
          paymentBy: null,
          paidAt: null,
          example: false,
        }
      : executed
        ? {
            navDate: executed.date,
            navValue: executed.value,
            paymentBy: paymentBy(executed.date),
            paidAt: payment?.sentAt ?? null,
            // A unit value entered in BO-62 for the demonstration, or a simulated fund's, not a
            // published one (D1 v250 `RachatTermineeEtats`: « Exemple de démonstration »; rule 9),
            // as its notice marks it.
            example: executed.enteredBy !== null || executed.source === SIMULATED_NAV_SOURCE,
          }
        : null
  return {
    id: r.id,
    reference: r.reference,
    status: r.status,
    kind: r.kind,
    allUnits: r.allUnits,
    unitsScaled: r.unitsScaled,
    amount: r.amount,
    currency: r.currency,
    requestedAt: r.requestedAt,
    confirmedAt: r.confirmedAt,
    confirmedWith: confirmedWith(confirmation?.after),
    confirmedByName: confirmer?.name ?? null,
    cancelledAt: r.cancelledAt,
    cancelledBy: r.cancelledBy,
    cancelledByName: canceller?.name ?? null,
    executedAt: r.executedAt,
    servedScaled: r.servedScaled,
    paidAmount: r.paidAmount,
    holder: { id: r.holderId, name: labels(r).holderName },
    preparedBy: labels(r).preparedBy,
    fund: {
      id: terms?.fundId ?? null,
      name: names?.fundName ?? '',
      shortName: names?.shortName ?? null,
    },
    shareClass: {
      id: r.shareClassId,
      code: names?.code ?? '',
      isin: names?.isin ?? null,
      unitDecimals: decimals,
    },
    position: {
      heldScaled: held,
      value: nav ? amountOf(held, decimals, nav.value) : null,
    },
    nav: nav
      ? {
          date: nav.date,
          value: nav.value,
          example:
            (lastEntered?.enteredBy ?? null) !== null ||
            lastEntered?.source === SIMULATED_NAV_SOURCE,
        }
      : null,
    estimate,
    dates,
    execution,
    outcome: served.outcome,
    // Centralised under a cap that serves it in part (D2 v166 7 b).
    capped: served.capped,
    // « Annuler ma demande » to a signatory of hers alone, as `cancelRedemption` allows (#560).
    cancellable:
      rights.audience !== 'backoffice' &&
      cancellable(r, side, now) === 'yes' &&
      (side === 'firm' ||
        (await authorize(db, rights, 'redemption.request', { kind: 'holder', id: r.holderId }))
          .allowed),
    // The firm's draft, still its own to change and send (« Reprendre plus tard »), and when it
    // was last saved (« Enregistré à 11:02 »).
    editable: r.status === 'draft',
    updatedAt: r.updatedAt,
    account,
    codeTo: caller ? maskAddress(caller.email, 5) : null,
    notice: notice ? { id: notice.id, issuedAt: notice.issuedAt } : null,
  }
}

export type RedemptionDetail = Awaited<ReturnType<typeof detail>>

/**
 * GET …/holders/{id}/redemption-terms?shareClassId= (INV-26's form, PAR-21's step 1): what may be
 * asked now on a class, on her direct units (her own session) or on the firm's (its adviser), at
 * the last NAV, and the dates a request received today keeps.
 */
export async function redemptionTerms(
  db: Database,
  rights: Rights,
  holderId: string,
  shareClassId: string,
  /** `except`: the request being edited, whose units are its own (PAR-21's draft taken up). */
  input: { now?: Date; except?: string } = {},
) {
  if (!isId(holderId) || !isId(shareClassId)) return notFound()
  if (input.except !== undefined && !isId(input.except)) return notFound()
  const action = rights.audience === 'partner' ? 'redemption.prepare' : 'redemption.request'
  const decision = await authorize(db, rights, action, { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const now = input.now ?? new Date()
  const today = parisDay(now)
  const terms = await classTerms(db, shareClassId, today)
  if (!terms) return notFound()
  const origin: Origin = rights.audience === 'partner' ? 'firm' : 'direct'
  const firms = rights.firms.map((f) => f.adviserFirmId)
  // Only the firm's own draft of this holder and class is taken up as its own: any other request
  // named keeps its units held.
  const [taken] = input.except
    ? await db
        .select({ id: t.redemptionRequest.id })
        .from(t.redemptionRequest)
        .where(
          and(
            eq(t.redemptionRequest.id, input.except),
            eq(t.redemptionRequest.holderId, holderId),
            eq(t.redemptionRequest.shareClassId, shareClassId),
            eq(t.redemptionRequest.status, 'draft'),
            firms.length > 0 ? inArray(t.redemptionRequest.adviserFirmId, firms) : sql`false`,
          ),
        )
    : []
  const units = await availableUnits(db, holderId, shareClassId, origin, taken?.id)
  const { available } = units
  const held = seenBy(rights, units)
  const [names] = await db
    .select({
      fundName: t.fund.name,
      shortName: t.fund.shortName,
      code: t.shareClass.code,
      isin: t.shareClass.isin,
      capBp: t.fund.redemptionCapBp,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.shareClass.id, shareClassId))
  // « Parts souscrites il y a moins de cinq ans » (D2 `PAR-21-rachat`; D1 « À savoir »): among
  // the units of the origin asked on, her direct orders' or the advised ones (#253).
  const [latest] = await db
    .select({ on: t.operation.valueDate })
    .from(t.operation)
    .leftJoin(t.subscription, eq(t.subscription.id, t.operation.subscriptionId))
    .where(
      and(
        eq(t.operation.holderId, holderId),
        eq(t.operation.shareClassId, shareClassId),
        eq(t.operation.type, 'subscription'),
        lte(t.operation.valueDate, today),
        origin === 'direct'
          ? eq(t.subscription.channel, 'direct')
          : sql`${t.subscription.channel} IS DISTINCT FROM 'direct'`,
      ),
    )
    .orderBy(desc(t.operation.valueDate))
    .limit(1)
  const fiveYearsAgo = `${Number(today.slice(0, 4)) - 5}${today.slice(4)}`
  const account = await payeeAccount(db, rights, holderId)
  const { centralisation, lastDay } = centralisationFor(today)
  return ok({
    holderId,
    origin,
    open: terms.open,
    fund: { id: terms.fundId, name: names?.fundName ?? '', shortName: names?.shortName ?? null },
    shareClass: {
      id: shareClassId,
      code: names?.code ?? '',
      isin: names?.isin ?? null,
      unitDecimals: terms.unitDecimals,
      rounding: terms.rounding,
    },
    heldScaled: held,
    availableScaled: available,
    /** « Déjà dans une demande » (D2 v166 8 bis): the open requests of this origin, oldest first. */
    // Only the firm's own requests are named: another firm's (one she left) still holds its units.
    inRequests: units.inRequests
      .filter((r) => origin === 'direct' || (r.adviserFirmId && firms.includes(r.adviserFirmId)))
      .map((r) => ({
        id: r.id,
        reference: r.reference,
        status: r.status,
        unitsScaled: r.unitsScaled,
      })),
    nav: terms.nav ? { date: terms.nav.date, value: terms.nav.value } : null,
    availableValue: terms.nav ? amountOf(available, terms.unitDecimals, terms.nav.value) : null,
    positionValue: terms.nav ? amountOf(held, terms.unitDecimals, terms.nav.value) : null,
    /** Units bought less than five years ago: a redemption may cost a tax advantage. */
    recentUnits: latest ? latest.on > fiveYearsAgo : false,
    capBp: names?.capBp ?? null,
    dates: { lastDay, centralisation, cutOffAt: cutOffAt(centralisation) },
    account,
  })
}

/** BO-83's filters: « En attente du client », « À centraliser », « Centralisées », « Terminées ». */
export const FUND_FILTERS = {
  awaiting: ['awaiting_confirmation'],
  to_centralise: ['requested'],
  centralised: ['centralised'],
  done: ['executed', 'partly_executed', 'not_executed', 'cancelled'],
} as const satisfies Record<string, readonly RedemptionRequest['status'][]>
export type FundFilter = keyof typeof FUND_FILTERS

/** The next centralisation of a day: this month's, until 5 pm on it, then the next month's. */
export function nextCentralisation(now: Date): string {
  const today = parisDay(now)
  const here = lastBusinessDay(today)
  return now < cutOffAt(here) ? here : centralisationFor(today).centralisation
}

/** BO-83's page of requests (D3 v161 17): « Demandes 1 à 50 sur 132 ». */
export const FUND_PAGE = 50

/**
 * GET …/funds/{id}/redemptions (BO-83 « Rachats »): the next centralisation and what it would
 * take, the requests of the fund oldest first with their filter (`?filter=`), by page of 50
 * (`?page=`, D3 v161 17), each with its holder, who entered it, its estimate, its run's dates,
 * the counts of each filter over all pages, and the fund's runs. A firm's draft is its own. The
 * middle office's (#560).
 */
export async function listFundRedemptions(
  db: Database,
  rights: Rights,
  fundId: string,
  input: { filter?: string | null; page?: number | null; now?: Date } = {},
) {
  const now = input.now ?? new Date()
  // The display filter of the guided journeys (PRD 50, 6.2): the list, its counts and the run it
  // previews take the seed's requests and the visitor's own.
  const shownHere = and(
    visible([t.redemptionRequest.visitorId]),
    visibleHolder(t.redemptionRequest.holderId),
  )
  // The next to run: the earliest day whose requests still wait, past its 5 pm too, or else the
  // day that takes this month's (« Prochaine centralisation »).
  const [due] = isId(fundId)
    ? await db
        .select({ day: min(t.redemptionRequest.cutOffDate) })
        .from(t.redemptionRequest)
        .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
        .where(
          and(
            eq(t.shareClass.fundId, fundId),
            eq(t.redemptionRequest.status, 'requested'),
            shownHere,
          ),
        )
    : []
  const upcoming = nextCentralisation(now)
  const next = due?.day && due.day < upcoming ? due.day : upcoming
  const seen = await previewRun(db, rights, fundId, next)
  if (!seen.ok) return seen
  const filter =
    input.filter && Object.hasOwn(FUND_FILTERS, input.filter) ? (input.filter as FundFilter) : null
  const statuses = filter
    ? [...FUND_FILTERS[filter]]
    : (Object.values(FUND_FILTERS).flat() as RedemptionRequest['status'][])
  // A draft the firm withdrew never reached the fund: it has no reference (D2 v166 8).
  const sent = isNotNull(t.redemptionRequest.reference)
  const ofFund = and(
    eq(t.shareClass.fundId, fundId),
    inArray(t.redemptionRequest.status, Object.values(FUND_FILTERS).flat()),
    sent,
    shownHere,
  )
  const counted = await db
    .select({ status: t.redemptionRequest.status, n: count() })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .where(ofFund)
    .groupBy(t.redemptionRequest.status)
  const counts = Object.fromEntries(
    Object.entries(FUND_FILTERS).map(([k, list]) => [
      k,
      counted
        .filter((c) => (list as readonly string[]).includes(c.status))
        .reduce((s, c) => s + c.n, 0),
    ]),
  ) as Record<FundFilter, number>
  const total = filter ? counts[filter] : Object.values(counts).reduce((sum, n) => sum + n, 0)
  const pages = Math.max(1, Math.ceil(total / FUND_PAGE))
  const asked = Number.isInteger(input.page) && (input.page ?? 0) > 0 ? (input.page as number) : 1
  const current = Math.min(asked, pages)
  const page = await db
    .select({
      request: t.redemptionRequest,
      unitDecimals: t.shareClass.unitDecimals,
      centralisedAt: t.redemptionRun.centralisedAt,
      navDate: t.redemptionRun.navDate,
      navEnteredBy: t.nav.enteredBy,
      // A guided journey's run executed at a value entered for it (D3 v206): an example too.
      demoNav: t.redemptionRun.demoNav,
      paidAt: t.payment.sentAt,
    })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .leftJoin(t.redemptionRun, eq(t.redemptionRun.id, t.redemptionRequest.runId))
    .leftJoin(t.nav, eq(t.nav.id, t.redemptionRequest.navId))
    .leftJoin(
      t.payment,
      and(
        eq(t.payment.operationId, t.redemptionRequest.operationId),
        eq(t.payment.direction, 'outgoing'),
      ),
    )
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        inArray(t.redemptionRequest.status, statuses),
        sent,
        shownHere,
      ),
    )
    .orderBy(asc(t.redemptionRequest.requestedAt), asc(t.redemptionRequest.id))
    .limit(FUND_PAGE)
    .offset((current - 1) * FUND_PAGE)
  const labels = await requestLabels(
    db,
    page.map((r) => r.request),
  )
  const navs = new Map<string, { date: string; value: string } | null>()
  for (const { request } of page) {
    if (navs.has(request.shareClassId)) continue
    const terms = await classTerms(db, request.shareClassId, parisDay(now))
    navs.set(request.shareClassId, terms?.nav ?? null)
  }
  // The requests still waiting, by the day the fund's calendar centralises them: a day that holds
  // only guided journeys' is centralised at once (D3 v206 `BO-83-parcours-etats`, state 1).
  const waiting = await db
    .select({ request: t.redemptionRequest, unitDecimals: t.shareClass.unitDecimals })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        eq(t.redemptionRequest.status, 'requested'),
        isNotNull(t.redemptionRequest.cutOffDate),
        shownHere,
      ),
    )
    .orderBy(asc(t.redemptionRequest.requestedAt), asc(t.redemptionRequest.id))
  const journeyHolders = await journeyRedemptions(db, [
    ...page.map((p) => p.request.holderId),
    ...waiting.map((p) => p.request.holderId),
  ])
  const waitingLabels = await requestLabels(
    db,
    waiting.map((r) => r.request),
  )
  const days = [...new Set(waiting.map((r) => r.request.cutOffDate as string))].sort()
  const journeys = days.flatMap((day) => {
    const of = waiting.filter((r) => r.request.cutOffDate === day)
    if (!of.every((r) => journeyHolders.has(r.request.holderId))) return []
    return [
      {
        centralisationDate: day,
        requests: of.map(({ request: r, unitDecimals }) => ({
          id: r.id,
          holderName: waitingLabels(r).holderName,
          kind: r.kind,
          unitsScaled: r.unitsScaled,
          amount: r.amount,
          unitDecimals,
          confirmedAt: r.confirmedAt,
        })),
      },
    ]
  })
  const items = page.map(
    ({ request: r, unitDecimals, centralisedAt, navDate, navEnteredBy, demoNav, paidAt }) => {
      const nav = navs.get(r.shareClassId)
      return {
        id: r.id,
        // A guided journey's client's (`journey_run.holder_id`): « Parcours guidé » (D3 v206).
        journey: journeyHolders.has(r.holderId),
        // BO-83's « Porteur » links to the holder's record; the class names its « part ».
        holderId: r.holderId,
        shareClassId: r.shareClassId,
        reference: r.reference,
        status: r.status,
        kind: r.kind,
        allUnits: r.allUnits,
        unitsScaled: r.unitsScaled,
        amount: r.amount,
        unitDecimals,
        requestedAt: r.requestedAt,
        confirmedAt: r.confirmedAt,
        cancelledAt: r.cancelledAt,
        cancelledBy: r.cancelledBy,
        cutOffDate: r.cutOffDate,
        servedScaled: r.servedScaled,
        paidAmount: r.paidAmount,
        // « Centralisée, le 31/12/2026 à 17:08 », « Exécuté, le 07/12/2026 », « À payer au plus
        // tard le 04/01/2027 » (D3 v161 16): its run's dates, and its payment's.
        centralisedAt,
        executedAt: r.executedAt,
        paymentBy: navDate ? paymentBy(navDate) : null,
        // « Payé le 08/12/2026 »: once BO-80 sent its payment.
        paidAt,
        // Executed at a NAV entered for the demonstration (BO-62): « … d'exemple » (D3 v161 16).
        navDate: r.operationId ? navDate : null,
        navExample: navEnteredBy != null || (r.operationId !== null && demoNav !== null),
        ...labels(r),
        // Before its execution, the estimate at the last NAV (« Estimation »); after, what was paid.
        estimated:
          r.kind === 'amount'
            ? (r.amount ?? 0)
            : nav
              ? amountOf(r.unitsScaled ?? 0, unitDecimals, nav.value)
              : null,
      }
    },
  )
  const runs = await db
    .select({
      id: t.redemptionRun.id,
      centralisationDate: t.redemptionRun.centralisationDate,
      status: t.redemptionRun.status,
      capRatioBp: t.redemptionRun.capRatioBp,
      centralisedBy: t.appUser.displayName,
      centralisedAt: t.redemptionRun.centralisedAt,
      executedAt: t.redemptionRun.executedAt,
      navDate: t.redemptionRun.navDate,
      // « Valeur liquidative de démonstration » of a guided journey's run (D3 v206), else null.
      demoNav: t.redemptionRun.demoNav,
      journey: t.redemptionRun.journey,
      requests:
        sql<number>`(SELECT count(*) FROM app.redemption_request r WHERE r.run_id = ${t.redemptionRun.id})`.mapWith(
          Number,
        ),
      paid: sql<number>`(SELECT coalesce(sum(r.paid_amount), 0) FROM app.redemption_request r WHERE r.run_id = ${t.redemptionRun.id})`.mapWith(
        Number,
      ),
    })
    .from(t.redemptionRun)
    .leftJoin(t.appUser, eq(t.appUser.id, t.redemptionRun.centralisedBy))
    .where(
      and(
        eq(t.redemptionRun.fundId, fundId),
        ne(t.redemptionRun.status, 'preparing'),
        visible([t.redemptionRun.visitorId]),
      ),
    )
    .orderBy(desc(t.redemptionRun.centralisationDate))
  return ok({
    next: seen.value,
    counts: { all: Object.values(counts).reduce((s, n) => s + n, 0), ...counts },
    items,
    page: { current, pages, total, size: FUND_PAGE },
    runs: runs.map(({ demoNav, journey, ...run }) => ({
      ...run,
      // Centralised before its calendar's day: a guided journey's (D3 v206), « maintenant au
      // lieu du 31/12/2026 »; executed at the value entered for it, `demoNav`.
      early: journey,
      demoNav,
    })),
    journeys,
  })
}

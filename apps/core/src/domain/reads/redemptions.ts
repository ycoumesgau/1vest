import { and, desc, eq, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { notFound, ok } from '../outcome'
import { paymentBy, unitsForAmount } from '../redemptions/compute'
import { requestLabels } from '../redemptions/labels'
import { availableUnits, classTerms } from '../redemptions/service'
import { decode, encode, limitOf, type PageInput } from './index'

/** A request past its execution: what was served is known, no estimate. */
const DONE: string[] = ['executed', 'partly_executed', 'not_executed', 'cancelled']

/**
 * A holder's redemption requests, newest first (INV-23 « Demandes de rachat », D1 v220
 * `DocOperations`: « Demande reçue »; INV-26 opens one): to the holder's own sessions and to the
 * back office, a firm's draft excepted; to a firm, those it prepared, its drafts included
 * (PAR-21, PAR-25 « Rachats »; #562): one she asked herself takes her direct units, which it
 * reads only by her switch (#253). Paged by cursor, as every list (domain API ADR).
 * Each line says what INV-21's « Vos opérations » and PAR-25's « Demandes de rachat » write of it
 * (D1 v272, D2 v180, #739): who prepared it, the estimate of a request by amount until its
 * execution, then what was served and paid, the day its payment is due and the day it left.
 */
export async function listRedemptionRequests(
  db: Database,
  rights: Rights,
  holderId: string,
  input: PageInput = {},
) {
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (rights.audience === 'partner' && firms.length === 0) return notFound()
  const limit = limitOf(input)
  const after = decode(input.cursor)
  const rows = await db
    .select({
      request: t.redemptionRequest,
      shareClass: {
        id: t.shareClass.id,
        code: t.shareClass.code,
        unitDecimals: t.shareClass.unitDecimals,
      },
      fund: { id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName },
      // Its NAV's day, or its ledger line's for a value entered for a guided journey (D3 v206).
      navDate: sql<string | null>`coalesce(${t.nav.date}, ${t.operation.valueDate})`,
      paidAt: t.payment.sentAt,
    })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    // The unit value it was executed at, and its payment once BO-80 sent it.
    .leftJoin(t.nav, eq(t.nav.id, t.redemptionRequest.navId))
    .leftJoin(t.operation, eq(t.operation.id, t.redemptionRequest.operationId))
    .leftJoin(
      t.payment,
      and(
        eq(t.payment.operationId, t.redemptionRequest.operationId),
        eq(t.payment.direction, 'outgoing'),
      ),
    )
    .where(
      and(
        eq(t.redemptionRequest.holderId, holderId),
        rights.audience === 'partner'
          ? and(
              inArray(t.redemptionRequest.adviserFirmId, firms),
              // A draft the firm withdrew leaves its client's record (D2 v166 8).
              or(
                ne(t.redemptionRequest.status, 'cancelled'),
                isNotNull(t.redemptionRequest.reference),
              ),
            )
          : // A firm's draft is its own until it sends it, withdrawn too (redemption-run ADR): a
            // request gets its reference when it reaches her.
            isNotNull(t.redemptionRequest.reference),
        after
          ? or(
              lt(t.redemptionRequest.requestedAt, after.at),
              and(
                eq(t.redemptionRequest.requestedAt, after.at),
                lt(t.redemptionRequest.id, after.id),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(t.redemptionRequest.requestedAt), desc(t.redemptionRequest.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const labels = await requestLabels(
    db,
    page.map((r) => r.request),
  )
  // « Environ 50,470 » (D1 v272): a request by amount, until its execution, at the class's last
  // unit value and its rounding, as INV-26 estimates it.
  const today = parisDay(new Date())
  // Capped, as INV-26 caps it, at the units the request may take: a unit value published since
  // it was made never makes INV-21 say more units than she holds (#739).
  const terms = new Map<string, Awaited<ReturnType<typeof classTerms>>>()
  const caps = new Map<string, number>()
  for (const { request: r } of page) {
    if (r.kind !== 'amount' || DONE.includes(r.status)) continue
    if (!terms.has(r.shareClassId)) {
      terms.set(r.shareClassId, await classTerms(db, r.shareClassId, today))
    }
    const origin = r.adviserFirmId ? 'firm' : 'direct'
    caps.set(r.id, (await availableUnits(db, r.holderId, r.shareClassId, origin, r.id)).available)
  }
  const items = page.map(({ request: r, shareClass, fund, navDate, paidAt }) => {
    const term = terms.get(r.shareClassId)
    return {
      id: r.id,
      reference: r.reference,
      adviserFirmId: r.adviserFirmId,
      kind: r.kind,
      unitsScaled: r.unitsScaled,
      amount: r.amount,
      currency: r.currency,
      status: r.status,
      requestedAt: r.requestedAt,
      confirmedAt: r.confirmedAt,
      cutOffDate: r.cutOffDate,
      cancelledAt: r.cancelledAt,
      shareClass,
      fund,
      preparedBy: labels(r).preparedBy,
      estimatedScaled:
        term?.nav && r.kind === 'amount'
          ? unitsForAmount(
              r.amount ?? 0,
              shareClass.unitDecimals,
              term.nav.value,
              term.rounding ?? 'down',
              caps.get(r.id) ?? 0,
            )
          : null,
      // Its line in the ledger once executed: INV-21 shows the request in its place.
      operationId: r.operationId,
      executedAt: r.executedAt,
      servedScaled: r.servedScaled,
      paidAmount: r.paidAmount,
      // « à verser au plus tard le 31/01/2027 », « versé le 22/01/2027 » (D1 v272).
      paymentBy: r.operationId && navDate ? paymentBy(navDate) : null,
      paidAt: r.operationId ? (paidAt ?? null) : null,
    }
  })
  const last = items.at(-1)
  return ok({
    items,
    next: rows.length > limit && last ? encode(last.requestedAt, last.id) : null,
  })
}

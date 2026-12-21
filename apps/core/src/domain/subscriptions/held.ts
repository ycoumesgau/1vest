import { and, desc, eq, gt, inArray, isNull, lte, ne, or, sum } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { statusDecision } from '../files/category'
import { parisDay } from '../files/fields'
import { type Held, kindsOf, minimumOf, NOTHING_HELD } from '../funds/eligibility'
import { toMicro } from '../payments/centralisation'
import type { Tx } from '../write'

/** An order signed and not issued yet: what its holder subscribes, issued or not (#654). */
const SIGNED_NOT_ISSUED = [
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'signed',
  'commitment_confirmed',
] as const

/**
 * What the holder holds of the class and of its fund, for the minimum's basis and the fund's
 * floor (#616, D3 v163; #619 point 4): units of the class, units of any class of the fund, and
 * what it subscribed in the fund in all, from the ledger's subscriptions (minor units): a
 * redemption lowers a position's cost, never what was subscribed. For a class's maximum (#654),
 * its other orders in the fund signed and not issued. The order being checked (`subscriptionId`)
 * is left out of both, as its amount is added to them.
 */
export async function heldOf(
  tx: Tx | Database,
  holderId: string | null,
  fundId: string,
  shareClassId: string,
  subscriptionId?: string,
): Promise<Held> {
  if (!holderId) return NOTHING_HELD
  const rows = await tx
    .select({ shareClassId: t.position.shareClassId })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .where(
      and(
        eq(t.position.holderId, holderId),
        eq(t.shareClass.fundId, fundId),
        gt(t.position.unitsScaled, 0),
      ),
    )
  const [subscribed] = await tx
    .select({ total: sum(t.operation.amount).mapWith(Number) })
    .from(t.operation)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
    .where(
      and(
        eq(t.operation.holderId, holderId),
        eq(t.shareClass.fundId, fundId),
        eq(t.operation.type, 'subscription'),
        subscriptionId
          ? or(isNull(t.operation.subscriptionId), ne(t.operation.subscriptionId, subscriptionId))
          : undefined,
      ),
    )
  const [pending] = await tx
    .select({ total: sum(t.subscription.amount).mapWith(Number) })
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        eq(t.subscription.fundId, fundId),
        inArray(t.subscription.status, [...SIGNED_NOT_ISSUED]),
        subscriptionId ? ne(t.subscription.id, subscriptionId) : undefined,
      ),
    )
  return {
    inClass: rows.some((r) => r.shareClassId === shareClassId),
    inFund: rows.length > 0,
    subscribedInFund: subscribed?.total ?? 0,
    pendingInFund: pending?.total ?? 0,
  }
}

/**
 * The holder's kinds as a class's rules read them (`kindsOf`): a person, or an entity and what
 * its organisation is regulated as. None without a holder (an LP team's order before its entity).
 */
export async function holderKindsOf(tx: Tx | Database, holderId: string | null): Promise<string[]> {
  if (!holderId) return []
  const [row] = await tx
    .select({ type: t.holder.type, regulatedStatus: t.organisation.regulatedStatus })
    .from(t.holder)
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  // As the journey reads them: an AIF declared counts (#790 point 5).
  return row ? journeyKindsOf(tx, { id: holderId, type: row.type }, row.regulatedStatus) : []
}

/** The class's last NAV published by today in Paris, as every other « last NAV » read is bounded. */
export async function lastNavOf(
  tx: Tx | Database,
  shareClassId: string,
  now = new Date(),
): Promise<{ value: string; date: string } | null> {
  const [last] = await tx
    .select({ value: t.nav.value, date: t.nav.date })
    .from(t.nav)
    .where(and(eq(t.nav.shareClassId, shareClassId), lte(t.nav.date, parisDay(now))))
    .orderBy(desc(t.nav.date))
    .limit(1)
  return last ?? null
}

/**
 * The class's minimum in minor units for an order (#616, #617), with the NAV a minimum in units
 * is read at, the class's last (one read, so the line's sentence and its verdict agree); the
 * minimum null when it has none yet (`minimum_unknown`).
 */
export async function minimumAndNav(
  tx: Tx | Database,
  cls: { id: string; minimumAmount: number | null; minimumUnits: number | null },
  now = new Date(),
): Promise<{ minimum: number | null; nav: { value: string; date: string } | null }> {
  if (!cls.minimumUnits) return { minimum: minimumOf(cls, null), nav: null }
  const nav = await lastNavOf(tx, cls.id, now)
  return { minimum: minimumOf(cls, nav ? toMicro(nav.value) : null), nav }
}

/** The class's minimum in minor units for an order: `minimumAndNav`'s minimum. */
export async function minimumFor(
  tx: Tx | Database,
  cls: { id: string; minimumAmount: number | null; minimumUnits: number | null },
  now = new Date(),
): Promise<number | null> {
  return (await minimumAndNav(tx, cls, now)).minimum
}

/** A count of units in millionths, the finest fraction a class may have, as an exact decimal. */
export function unitsText(micro: bigint): string {
  const whole = micro / 1_000_000n
  const fraction = (micro % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : String(whole)
}

/** A class's scaled units (`unitsScaled`, at its `unitDecimals`, 0 to 6) in millionths. */
export const microUnits = (scaled: bigint, decimals: number) => scaled * 10n ** BigInt(6 - decimals)

/**
 * The units the holder subscribed in the fund, every class together, from the ledger's
 * subscriptions, as an exact decimal (« 126.023 »): BO-21's line 1 says it under a minimum in
 * units on the total subscribed (#656, D3 v165 `BO-21-minimum-etats`).
 */
export async function unitsSubscribedInFund(
  tx: Tx | Database,
  holderId: string | null,
  fundId: string,
): Promise<string> {
  if (!holderId) return '0'
  const rows = await tx
    .select({ units: sum(t.operation.unitsScaled), decimals: t.shareClass.unitDecimals })
    .from(t.operation)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
    .where(
      and(
        eq(t.operation.holderId, holderId),
        eq(t.shareClass.fundId, fundId),
        eq(t.operation.type, 'subscription'),
      ),
    )
    .groupBy(t.shareClass.id, t.shareClass.unitDecimals)
  return unitsText(
    rows.reduce((total, r) => total + microUnits(BigInt(r.units ?? 0), r.decimals), 0n),
  )
}

/**
 * Where an entity stands as an AIF (#790 point 5, D1 v278, D3 v186): `confirmed` once compliance
 * confirmed it in BO-42's block 5 (`regulated_status` `aif`), `declared` while the entity
 * declares it and compliance has not set it aside, else null.
 */
export async function aifStandingOf(
  tx: Tx | Database,
  holderId: string | null,
): Promise<'confirmed' | 'declared' | null> {
  if (!holderId) return null
  const [row] = await tx
    .select({
      confirmed: t.organisation.regulatedStatus,
      declared: t.organisation.declaredRegulatedStatus,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  if (!row) return null
  if (row.confirmed === 'aif') return 'confirmed'
  if (row.declared !== 'aif') return null
  // Compliance's latest decision on it (BO-42's block 5): set aside, the minimum applies.
  return (await statusDecision(tx, holderId))?.decision === 'not_retained' ? null : 'declared'
}

/**
 * The holder's kinds as the journey reads them (INV-52, INV-67, PAR-33): an AIF declared counts
 * as one, as the core decision on #790 sets (« Si 1vest ne le confirme pas, le minimum de la
 * part s'applique »). BO-21's line 1 still blocks it until compliance confirms (`checks.ts`),
 * so the approval never takes the waiver on a declaration alone.
 */
export async function journeyKindsOf(
  tx: Tx | Database,
  holder: { id: string; type: string },
  regulatedStatus: string | null,
): Promise<string[]> {
  const aif = holder.type === 'legal_entity' ? await aifStandingOf(tx, holder.id) : null
  return kindsOf({ type: holder.type, regulatedStatus: aif ? 'aif' : regulatedStatus })
}

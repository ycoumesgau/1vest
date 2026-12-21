import { eq } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { accessFloor, conditionsWaived, distributionFeeRefusal } from '../funds/eligibility'
import { notFound, type Outcome, ok } from '../outcome'
import { heldOf, journeyKindsOf, minimumFor } from './held'

/**
 * What the amount step says before any entry (#897, D2 v170 PAR-31-minimum 3 a to 3 g, D2 v186
 * PAR-31-plafond 5 a to 5 d and 6; D1 INV-52 in the first person): the order's least and most
 * amounts on their basis, from what the holder already subscribed, the fund's floor, and a class
 * that takes no distribution fee. The same rules `checkOrder` refuses with (`amountRefusal`,
 * `distributionFeeRefusal`), read before the click; the write checks again.
 */
export type AmountLimits = {
  /** The class's minimum in minor units; null when it is in units with no NAV yet (3 g). */
  minimum: number | null
  minimumUnits: number | null
  minimumBasis: 'initial' | 'cumulated' | null
  /** The fund's access floor for this holder's first subscription in it (3 f), else 0. */
  floor: number
  /** The class's maximum in minor units (5), on the minimum's basis, or null. */
  maximum: number | null
  /** What the holder already subscribed in the fund, every class, and its orders signed. */
  subscribedInFund: number
  pendingInFund: number
  inClass: boolean
  inFund: boolean
  /** A holder the class's rules open it to without its minimum (`conditionsWaivedFor`). */
  waived: boolean
  /** The least this order may be, or 0 when nothing is asked; null when unknown (3 g). */
  least: number | null
  /** The most this order may be, or null without a maximum; 0 or less: reached (5 d). */
  most: number | null
  /** The class takes no distribution fee for this holder (6): the fee is 0 %, read only. */
  noDistributionFee: boolean
}

export function limitsOf(input: {
  minimum: number | null
  minimumUnits: number | null
  minimumBasis: string | null
  maximum: number | null
  floor: number
  held: { inClass: boolean; inFund: boolean; subscribedInFund: number; pendingInFund?: number }
  waived: boolean
  noDistributionFee: boolean
}): AmountLimits {
  const { held } = input
  const basis =
    input.minimumBasis === 'initial' || input.minimumBasis === 'cumulated'
      ? input.minimumBasis
      : null
  const pending = held.pendingInFund ?? 0
  const floor = held.inFund ? 0 : input.floor
  // The class's minimum for this order, on its basis (`amountRefusal`).
  const ofClass =
    input.minimum === null
      ? null
      : input.waived || input.minimum <= 0
        ? 0
        : basis === 'initial'
          ? held.inClass
            ? 0
            : input.minimum
          : basis === 'cumulated'
            ? Math.max(0, input.minimum - held.subscribedInFund)
            : input.minimum
  const least = ofClass === null ? null : Math.max(ofClass, floor)
  const most =
    input.maximum == null
      ? null
      : basis === 'cumulated'
        ? input.maximum - held.subscribedInFund - pending
        : input.maximum
  return {
    minimum: input.minimum,
    minimumUnits: input.minimumUnits,
    minimumBasis: basis,
    floor,
    maximum: input.maximum,
    subscribedInFund: held.subscribedInFund,
    pendingInFund: pending,
    inClass: held.inClass,
    inFund: held.inFund,
    waived: input.waived,
    least,
    most,
    noDistributionFee: input.noDistributionFee,
  }
}

/** `GET …/subscriptions/{id}/amount-limits`: the limits of an order that has its class. */
export async function amountLimits(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<AmountLimits | null>> {
  const decision = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!decision.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  if (!sub.shareClassId || !sub.holderId) return ok(null)
  const [cls] = await db.select().from(t.shareClass).where(eq(t.shareClass.id, sub.shareClassId))
  const [holder] = await db.select().from(t.holder).where(eq(t.holder.id, sub.holderId))
  const [fund] = await db
    .select({ access: t.fund.investorAccess })
    .from(t.fund)
    .where(eq(t.fund.id, sub.fundId))
  if (!cls || !holder) return ok(null)
  const [org] = holder.organisationId
    ? await db
        .select({ regulatedStatus: t.organisation.regulatedStatus })
        .from(t.organisation)
        .where(eq(t.organisation.id, holder.organisationId))
    : []
  const kinds = await journeyKindsOf(db, holder, org?.regulatedStatus ?? null)
  return ok(
    limitsOf({
      minimum: await minimumFor(db, cls, now),
      minimumUnits: cls.minimumUnits,
      minimumBasis: cls.minimumBasis,
      maximum: cls.maximumAmount,
      floor: accessFloor(fund?.access ?? null, holder.mifidCategory),
      held: await heldOf(db, holder.id, sub.fundId, cls.id, sub.id),
      waived: conditionsWaived(cls, kinds),
      noDistributionFee: distributionFeeRefusal(cls, kinds, 1) !== null,
    }),
  )
}

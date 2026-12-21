import { and, gte, inArray, isNull, lte, or } from 'drizzle-orm'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { parisDay } from '../files/fields'
import type { Rights } from './authorize'

/**
 * The classes firms may sell (D2 v137, PAR-40 and PAR-41): those their distribution agreements
 * cover on the day in Paris (`distribution_agreement`, one row per class), as BO-25 reads them,
 * each with the yearly retrocession its agreement sets, in basis points, or null (D2 v138). Of
 * two agreements on one class (an adviser of two firms), the higher rate is kept.
 */
export async function agreedClasses(
  db: Executor,
  firmIds: string[],
  now: Date,
): Promise<ReadonlyMap<string, number | null>> {
  if (firmIds.length === 0) return new Map()
  const day = parisDay(now)
  const rows = await db
    .select({
      id: t.distributionAgreement.shareClassId,
      bp: t.distributionAgreement.retrocessionBp,
    })
    .from(t.distributionAgreement)
    .where(
      and(
        inArray(t.distributionAgreement.adviserFirmId, firmIds),
        lte(t.distributionAgreement.startsOn, day),
        or(isNull(t.distributionAgreement.endsOn), gte(t.distributionAgreement.endsOn, day)),
      ),
    )
  const rates = new Map<string, number | null>()
  for (const r of rows) {
    const had = rates.get(r.id) ?? null
    rates.set(r.id, had == null ? r.bp : r.bp == null ? had : Math.max(had, r.bp))
  }
  return rates
}

/**
 * What a partner session reads as open to its firm: a class one of its firms' agreements covers.
 * An adviser of two firms sees the union; an order is checked against the client's own firm
 * (`createDraft`). Empty for a session that is not a firm's.
 */
export const firmOpenClasses = (
  db: Executor,
  rights: Pick<Rights, 'audience' | 'firms'>,
  now = new Date(),
) =>
  agreedClasses(
    db,
    rights.audience === 'partner' ? rights.firms.map((f) => f.adviserFirmId) : [],
    now,
  )

import { and, desc, eq, gt, gte, isNull, lte, ne, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'

/**
 * INV-101's facts atop « Mon dossier investisseur »: when the file is next to be updated and why,
 * and the suitability that stands (« Adéquation de vos investissements »).
 */

/**
 * « Prochaine mise à jour, avant le 14/02/2027, votre carte d'identité expire à cette date »: the
 * earliest of the file's review date, the end of validity of a current block the session reads,
 * and the end of the appropriateness test that stands for a type of fund (D1 v225 DossierDirect:
 * « votre test du caractère approprié expire à cette date »); `reason` is `review`, that block's
 * kind, or `appropriateness`. The review wins a tie, then a block. Null without any.
 */
export function nextUpdate(
  nextReviewAt: string | null,
  blocks: { kind: string; validUntil: string | null }[],
  testsUntil: (string | null)[] = [],
): { dueOn: string; reason: string } | null {
  let next: { dueOn: string; reason: string } | null = nextReviewAt
    ? { dueOn: nextReviewAt, reason: 'review' }
    : null
  const ends = [
    ...blocks.map((b) => ({ dueOn: b.validUntil, reason: b.kind })),
    ...testsUntil.map((dueOn) => ({ dueOn, reason: 'appropriateness' })),
  ]
  for (const e of ends) {
    if (e.dueOn && (!next || e.dueOn < next.dueOn)) next = { dueOn: e.dueOn, reason: e.reason }
  }
  return next
}

/** The types of fund an appropriateness test is taken for (`fund.fundType`). */
export const TESTED_PROFILES = ['evergreen', 'closed_ended'] as const
type TestedProfile = (typeof TESTED_PROFILES)[number]
export type ProfileTest = {
  liquidityProfile: TestedProfile
  result: 'appropriate' | 'warning'
  doneAt: Date
  validUntil: string | null
}

/**
 * The appropriateness test that stands for each type of fund (D1 v225 DossierDirect « Approprié,
 * pour les fonds ouverts (evergreen) »): its latest attempt, not blocking and still valid today
 * (Paris). A type with none is not in the list.
 */
export async function testsByProfile(
  db: Pick<Database, 'select'>,
  holderId: string,
  now: Date = new Date(),
): Promise<ProfileTest[]> {
  const rows = await db
    .select({
      liquidityProfile: t.suitability.liquidityProfile,
      result: t.suitability.result,
      doneAt: t.suitability.doneAt,
      validUntil: t.suitability.validUntil,
    })
    .from(t.suitability)
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        eq(t.suitability.type, 'appropriateness_test'),
        or(isNull(t.suitability.validUntil), gte(t.suitability.validUntil, parisDay(now))),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
  const tests: ProfileTest[] = []
  for (const profile of TESTED_PROFILES) {
    // The latest attempt decides: a blocked one leaves the type without a test that stands.
    const latest = rows.find((r) => r.liquidityProfile === profile)
    if (latest && (latest.result === 'appropriate' || latest.result === 'warning')) {
      tests.push({
        liquidityProfile: profile,
        result: latest.result,
        doneAt: latest.doneAt,
        validUntil: latest.validUntil,
      })
    }
  }
  return tests
}

/** The suitability shown: who set it (an adviser's attestation) and the order it was for. */
export type StandingSuitability = {
  type: 'adviser_attestation' | 'appropriateness'
  doneAt: Date
  validUntil: string | null
  by: { name: string | null; firm: string | null } | null
  subscription: { id: string; fundName: string } | null
  /** A test's: the test that stands for each type of fund, and the types with none yet. */
  profiles: ProfileTest[] | null
  untested: TestedProfile[] | null
}

/**
 * The latest suitability of the holder that still stands: not blocking, and valid today (Paris)
 * or without an end. An attestation names its adviser and the firm the adviser was a member of
 * when attesting; a test, no one. The order it was for is named only to a session that reads
 * that order (a direct order its client keeps from her firm, #253): otherwise `subscription` is
 * null.
 */
export async function standingSuitability(
  db: Pick<Database, 'select'>,
  rights: Rights,
  holderId: string,
  now: Date = new Date(),
): Promise<StandingSuitability | null> {
  const [row] = await db
    .select({
      type: t.suitability.type,
      doneAt: t.suitability.doneAt,
      doneBy: t.suitability.doneBy,
      validUntil: t.suitability.validUntil,
      byName: t.appUser.displayName,
      subscriptionId: t.subscription.id,
      fundName: t.fund.name,
    })
    .from(t.suitability)
    .leftJoin(t.appUser, eq(t.appUser.id, t.suitability.doneBy))
    .leftJoin(t.subscription, eq(t.subscription.id, t.suitability.subscriptionId))
    .leftJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        eq(t.suitability.holderId, holderId),
        ne(t.suitability.result, 'blocked'),
        or(isNull(t.suitability.validUntil), gte(t.suitability.validUntil, parisDay(now))),
      ),
    )
    .orderBy(desc(t.suitability.doneAt))
    .limit(1)
  if (!row) return null
  const attested = row.type === 'adviser_attestation'
  // The attesting adviser's firm on the day: a membership begun by then and not yet revoked.
  const [firm] =
    attested && row.doneBy
      ? await db
          .select({ name: t.organisation.legalName })
          .from(t.firmMembership)
          .innerJoin(t.organisation, eq(t.organisation.id, t.firmMembership.adviserFirmId))
          .where(
            and(
              eq(t.firmMembership.userId, row.doneBy),
              lte(t.firmMembership.createdAt, row.doneAt),
              or(isNull(t.firmMembership.revokedAt), gt(t.firmMembership.revokedAt, row.doneAt)),
            ),
          )
          .orderBy(desc(t.firmMembership.createdAt))
          .limit(1)
      : []
  const readable =
    row.subscriptionId &&
    row.fundName &&
    (
      await authorize(db as Database, rights, 'subscription.read', {
        kind: 'subscription',
        id: row.subscriptionId,
      })
    ).allowed
  return {
    type: attested ? 'adviser_attestation' : 'appropriateness',
    doneAt: row.doneAt,
    validUntil: row.validUntil,
    by: attested ? { name: row.byName, firm: firm?.name ?? null } : null,
    subscription: readable
      ? { id: row.subscriptionId as string, fundName: row.fundName as string }
      : null,
    ...(attested ? { profiles: null, untested: null } : await byProfile(db, holderId, now)),
  }
}

async function byProfile(db: Pick<Database, 'select'>, holderId: string, now: Date) {
  const profiles = await testsByProfile(db, holderId, now)
  return {
    profiles,
    untested: TESTED_PROFILES.filter((p) => !profiles.some((x) => x.liquidityProfile === p)),
  }
}
